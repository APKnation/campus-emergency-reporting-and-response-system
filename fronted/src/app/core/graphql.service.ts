import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';
import { GRAPHQL_URL } from './env';
import { TokenStore } from './token.store';

interface GraphQLError {
  message: string;
  extensions?: { code?: string; originalError?: { message?: string | string[]; statusCode?: number } };
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: GraphQLError[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Turn any thrown value into a message that is safe and useful to show a user. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return err instanceof ApiError ? err.message : fallback;
}

const FIELD_NAMES: Record<string, string> = {
  fullName: 'Full name',
  email: 'Email',
  password: 'Password',
  newPassword: 'New password',
  currentPassword: 'Current password',
  phone: 'Phone',
  identifier: 'Student / staff ID',
  name: 'Name',
  title: 'Title',
  body: 'Message',
  description: 'Description',
  summary: 'Resolution summary',
  reason: 'Reason',
  note: 'Note',
  department: 'Department',
  sortOrder: 'Sort order',
  categoryId: 'Category',
  locationId: 'Campus place',
  locationDescription: 'Spot description',
  latitude: 'Map position',
  longitude: 'Map position',
  severity: 'Severity',
  priority: 'Priority',
};

/** The server's validation messages start with the property name. Put the on-screen label there. */
function readable(message: string): string {
  return message.replace(/^\w+/, (word) => FIELD_NAMES[word] ?? word);
}

function toApiError(errors: GraphQLError[]): ApiError {
  const first = errors[0];
  const original = first.extensions?.originalError;
  const detail = Array.isArray(original?.message) ? original.message.map(readable).join('. ') : original?.message;
  const unauthenticated =
    first.extensions?.code === 'UNAUTHENTICATED' || original?.statusCode === 401 || /Authentication required/i.test(first.message);
  return new ApiError(
    detail ?? first.message,
    unauthenticated ? 'UNAUTHENTICATED' : first.extensions?.code,
    original?.statusCode,
  );
}

/** Minimal GraphQL-over-HTTP client. All API calls go through here. */
@Injectable({ providedIn: 'root' })
export class GraphqlService {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenStore);

  /** Emits when the server rejects the current session. */
  readonly unauthorized$ = new Subject<void>();

  async request<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const token = this.tokens.get();
    let body: GraphQLResponse<T>;
    try {
      body = await firstValueFrom(
        this.http.post<GraphQLResponse<T>>(
          GRAPHQL_URL,
          { query, variables },
          { headers: token ? { Authorization: `Bearer ${token}` } : {} },
        ),
      );
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        if (err.status === 0) {
          throw new ApiError('Cannot reach the server. Check your connection and try again.', 'NETWORK');
        }
        if (err.status === 429) throw new ApiError('Too many requests. Please wait a moment and try again.', 'RATE_LIMITED', 429);
        const errors = (err.error as GraphQLResponse<T> | null)?.errors;
        if (errors?.length) throw this.handle(toApiError(errors));
      }
      throw new ApiError('The server could not complete the request.', 'SERVER');
    }
    if (body.errors?.length) throw this.handle(toApiError(body.errors));
    return body.data as T;
  }

  private handle(error: ApiError): ApiError {
    if (error.code === 'UNAUTHENTICATED' && this.tokens.get()) this.unauthorized$.next();
    return error;
  }
}
