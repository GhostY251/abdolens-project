import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { ABDOLENS_CONFIG } from './abdolens.config';
import { SessionService } from './session.service';

// What the backend sends back when something is refused:
//   { error: "a sentence for the user", details: { code: "WORK_PENDING", ... } | [{field, message}] }
export interface ApiError {
  status: number;
  message: string;
  code: string | null;
  details: any;
  body: any; // the whole answer (some 409s carry data, e.g. the nurse's "possible match")
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof HttpErrorResponse) {
    const body = error.error ?? {};
    const details = body.details ?? null;
    let message: string = body.error ?? (error.status === 0 ? 'The AbdoLens server is not reachable.' : error.message);
    // Field errors from validation: add them to the sentence.
    if (Array.isArray(details) && details.length) {
      message += ' ' + details.map((d: { field: string; message: string }) => `${d.field}: ${d.message}`).join('; ');
    }
    return { status: error.status, message, code: details && !Array.isArray(details) ? details.code ?? null : null, details, body };
  }
  return { status: 0, message: String((error as Error)?.message ?? error), code: null, details: null, body: null };
}

// Every call to the backend goes through here: it adds the token, and sends the person back
// to the login screen when the session is no longer valid (401).
@Injectable({ providedIn: 'root' })
export class ApiService {
  constructor(private http: HttpClient, private session: SessionService) {}

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.session.token ?? ''}` });
  }

  private handle<T>(request: Observable<T>): Observable<T> {
    return request.pipe(
      catchError((error: unknown) => {
        const apiError = toApiError(error);
        if (apiError.status === 401) this.session.toLogin(apiError.message);
        return throwError(() => apiError);
      }),
    );
  }

  get<T>(path: string, params?: Record<string, string>): Observable<T> {
    return this.handle(this.http.get<T>(ABDOLENS_CONFIG.apiUrl + path, { headers: this.headers(), params: params ? new HttpParams({ fromObject: params }) : undefined }));
  }

  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.handle(this.http.post<T>(ABDOLENS_CONFIG.apiUrl + path, body, { headers: this.headers() }));
  }

  put<T>(path: string, body: unknown = {}): Observable<T> {
    return this.handle(this.http.put<T>(ABDOLENS_CONFIG.apiUrl + path, body, { headers: this.headers() }));
  }
}
