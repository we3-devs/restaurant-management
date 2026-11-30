import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { CustomerJwtPayload } from '../types/customer-jwt-payload';

/**
 * Allows public guest actions to continue without a usable customer token.
 * The controller must still enforce its own anonymous access policy; this is
 * only appropriate for routes that independently validate guest access.
 */
@Injectable()
export class OptionalCustomerJwtAuthGuard extends AuthGuard('jwt-customer') {
  handleRequest<TUser = CustomerJwtPayload>(err: unknown, user: TUser): TUser {
    if (err || !user) return null as TUser;
    return user;
  }
}
