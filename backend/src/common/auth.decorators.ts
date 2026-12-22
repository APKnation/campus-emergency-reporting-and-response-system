import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Role } from './enums.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  teamId: string | null;
  /** The session this request belongs to (from the access token). */
  sessionId?: string;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/** Opt a resolver/controller out of the global JWT guard. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
/** Restrict a resolver/controller to the given roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Resolve the underlying HTTP request for both REST and GraphQL execution contexts. */
export function getRequest(context: ExecutionContext): any {
  if (context.getType<string>() === 'graphql') {
    return GqlExecutionContext.create(context).getContext().req;
  }
  return context.switchToHttp().getRequest();
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => getRequest(context).user,
);
