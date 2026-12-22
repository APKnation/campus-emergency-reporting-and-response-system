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

  /** Emits the new access token after a silent refresh. */
  readonly refreshed$ = new Subject<string>();
  private refreshing: Promise<boolean> | null = null;

  async request<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    try {
      return await this.send<T>(query, variables);
    } catch (err) {
      const canRetry =
        err instanceof ApiError &&
        err.code === 'UNAUTHENTICATED' &&
        !!this.tokens.get() &&
        !!this.tokens.getRefresh() &&
        !/\b(login|register|refreshSession|logout)\(/.test(query);
      // The access token is short-lived: swap it silently once, then repeat the call.
      if (canRetry && (await this.refresh())) {
        try {
          return await this.send<T>(query, variables);
        } catch (retryErr) {
          throw retryErr instanceof ApiError ? this.handle(retryErr) : retryErr;
        }
      }
      throw err instanceof ApiError ? this.handle(err) : err;
    }
  }

  /** One refresh at a time; concurrent callers share it. */
  private refresh(): Promise<boolean> {
    return (this.refreshing ??= this.doRefresh().finally(() => (this.refreshing = null)));
  }

  private async doRefresh(): Promise<boolean> {
    const used = this.tokens.getRefresh();
    if (!used) return false;
    try {
      const body = await firstValueFrom(
        this.http.post<GraphQLResponse<{ refreshSession: { accessToken: string; refreshToken: string } }>>(GRAPHQL_URL, {
          query: 'mutation($i:RefreshInput!){refreshSession(input:$i){accessToken refreshToken}}',
          variables: { i: { refreshToken: used } },
        }),
      );
      const r = body.data?.refreshSession;
      if (!r) return this.rotatedElsewhere(used);
      this.tokens.set(r.accessToken);
      this.tokens.setRefresh(r.refreshToken);
      this.refreshed$.next(r.accessToken);
      return true;
    } catch {
      return this.rotatedElsewhere(used);
    }
  }

  /** Another tab may have refreshed first; if so its new tokens are already in storage. */
  private rotatedElsewhere(used: string): boolean {
    const latest = this.tokens.getRefresh();
    if (latest && latest !== used && this.tokens.get()) {
      this.refreshed$.next(this.tokens.get()!);
      return true;
    }
    return false;
  }

  private async send<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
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
        if (errors?.length) throw toApiError(errors);
      }
      throw new ApiError('The server could not complete the request.', 'SERVER');
    }
    if (body.errors?.length) throw toApiError(body.errors);
    return body.data as T;
  }

  private handle(error: ApiError): ApiError {
    if (error.code === 'UNAUTHENTICATED' && this.tokens.get()) this.unauthorized$.next();
    return error;
  }
}
