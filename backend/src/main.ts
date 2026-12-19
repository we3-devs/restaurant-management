import './config/load-env';
import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { httpCompression } from './common/middleware/http-compression.middleware';
import { AppConfig } from './config/configuration';
import {
  UPLOADS_ROUTE,
  resolveUploadDir,
} from './modules/uploads/uploads.constants';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    logger:
      process.env.NODE_ENV !== 'production'
        ? ['debug', 'error', 'log', 'warn', 'verbose']
        : ['error', 'warn', 'log'],
  });

  // Without this, NestJS never runs its shutdown lifecycle on SIGTERM/SIGINT,
  // so TypeOrmModule never calls dataSource.destroy() — every restart (dev
  // --watch reload, deploy, manual kill) abandons the pool's connections to
  // the DB instead of closing them, leaking them until the DB's own
  // idle-connection reaper notices. Directly implicated in connection-pool
  // exhaustion observed during profiling. .
  app.enableShutdownHooks();

  const configService = app.get(ConfigService<AppConfig>);

  // req.ip / X-Forwarded-For are only trustworthy once Express is told exactly
  // how many reverse proxies sit in front of it — used by the quick-order QR
  // flow's IP-match access check (see qr-access.util.ts). A hop count of 0
  // (the default) trusts nothing beyond the raw socket peer, matching prior
  // behavior for every deployment that hasn't set TRUST_PROXY_HOPS.
  app.set('trust proxy', configService.get('app', { infer: true })!.trustProxyHops);

  app.useLogger(app.get(Logger));
  // Emit one structured completion record per API request. The path excludes
  // query strings and request bodies/credentials are never logged.
  app.use((req, res, next) => {
    if (
      process.env.HTTP_REQUEST_LOGGING === 'false' ||
      !req.path.startsWith('/api/')
    ) {
      next();
      return;
    }

    const requestId = randomUUID().slice(0, 8);
    const startedAt = process.hrtime.bigint();
    (req as typeof req & { requestId?: string }).requestId = requestId;
    let logged = false;

    const logRequest = (aborted: boolean) => {
      if (logged) return;
      logged = true;

      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const statusCode = res.statusCode;
      const issueTypes: string[] = [];
      if (aborted) issueTypes.push('client_disconnect');
      if (statusCode >= 500) issueTypes.push('server_error');
      else if (statusCode >= 400) issueTypes.push('client_error');
      if (durationMs >= 1_000) issueTypes.push('slow_request');

      const record = {
        event: 'http.request',
        requestId,
        method: req.method,
        path: req.path,
        statusCode,
        durationMs: Math.round(durationMs),
        issueTypes,
        ip: req.ip,
        tenantSlug: req.get('x-tenant-slug') ?? undefined,
        timestamp: new Date().toISOString(),
      };
      const line = JSON.stringify(record);

      if (statusCode >= 500 || aborted) console.error(line);
      else if (statusCode >= 400 || issueTypes.includes('slow_request')) console.warn(line);
      else console.log(line);
    };

    res.once('finish', () => logRequest(false));
    res.once('close', () => {
      if (!res.writableFinished) logRequest(true);
    });
    next();
  });
  app.setGlobalPrefix('api');
  app.use(helmet());
  // Branding files are public and consumed by separate app origins, including
  // browser requests made before authentication. Scope this relaxation to the
  // upload path; all other API responses retain Helmet's same-origin policy.
  app.use('/api/uploads', (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });
  // zstd for clients that accept it, brotli/gzip otherwise.
  app.use(httpCompression());
  app.enableCors({
    origin: configService.get('app', { infer: true })!.frontendUrls,
    credentials: true,
  });

  // Uploaded branding (logo/favicon). Filenames are UUIDs and never rewritten,
  // so these are safe to cache immutably.
  app.useStaticAssets(resolveUploadDir(configService), {
    prefix: `/${UPLOADS_ROUTE}`,
    immutable: true,
    maxAge: '30d',
    setHeaders: (res) => {
      // helmet() defaults Cross-Origin-Resource-Policy to same-origin, which
      // would stop all three apps — each a different origin from this API —
      // from rendering an uploaded logo or favicon at all. Relaxed here only,
      // for what are public brand images by definition.
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('RMS API')
    .setDescription(
      [
        'Restaurant Management System REST API.',
        '',
        'Authentication uses httpOnly cookies in the web applications. The Bearer scheme is also exposed for API clients and local testing.',
        '',
        'All monetary amounts are expressed in the outlet currency. Payment totals are derived from the payment ledger; clients must not calculate or submit paidAmount/dueAmount.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Staff access token. Browser clients use the auth cookie instead.',
      },
      'bearer',
    )
    .addTag('auth', 'Authentication and session management')
    .addTag('orders', 'Orders, order items, and order lifecycle')
    .addTag('order-payments', 'Payment ledger entries and refunds')
    .addTag('customer-auth', 'Customer OTP authentication')
    .addTag('customer-portal', 'Authenticated customer portal')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig, {
    deepScanRoutes: true,
  });
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ErrorResponse = {
    type: 'object',
    required: ['statusCode', 'message', 'error', 'timestamp', 'path'],
    properties: {
      statusCode: { type: 'integer', example: 409 },
      message: {
        oneOf: [
          { type: 'string' },
          { type: 'array', items: { type: 'string' } },
        ],
        example: 'Conflict',
      },
      error: { type: 'string', example: 'ConflictException' },
      timestamp: { type: 'string', format: 'date-time' },
      path: { type: 'string', example: '/api/orders/8/status' },
    },
  };
  for (const pathItem of Object.values(document.paths)) {
    for (const operation of Object.values(pathItem ?? {})) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        !('responses' in operation)
      )
        continue;
      const responses = (operation as { responses: Record<string, unknown> })
        .responses;
      for (const status of ['400', '401', '403', '404', '409', '500']) {
        responses[status] ??= {
          description: 'Error response',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ErrorResponse' },
            },
          },
        };
      }
    }
  }
  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: true,
    jsonDocumentUrl: 'docs-json',
    swaggerOptions: { persistAuthorization: true },
  });

  const port = configService.get('app', { infer: true })!.port;
  await app.listen(port);
}
void bootstrap();
