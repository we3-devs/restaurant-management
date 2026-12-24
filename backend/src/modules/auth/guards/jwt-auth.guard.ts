import { ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { AuthenticatedRequest } from '../types/authenticated-request';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const authenticated = await super.canActivate(context);
    if (!authenticated) return false;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.user?.isSuperadmin === true) {
      throw new ForbiddenException('Control-plane accounts cannot access the tenant API');
    }
    return true;
  }

  handleRequest(
    err: Error | null,
    user: AuthenticatedRequest['user'] | false | null,
    info: unknown,
    context: ExecutionContext,
    status?: number,
  ): AuthenticatedRequest['user'] {
    if (err || !user) {
      const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
      const authorization = request.headers.authorization;
      const reason = info instanceof Error ? info.message.slice(0, 100) : 'token_rejected';
      this.logger.warn(
        `[AUTH:JWT_REJECTED] method=${request.method} path=${request.path} bearer=${authorization?.startsWith('Bearer ') ? 'present' : 'missing'} reason=${reason}`,
      );
    }
    return super.handleRequest(err, user, info, context, status);
  }
}
