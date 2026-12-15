// An error we throw on purpose. The error handler turns it into a clean JSON answer.
export class HttpError extends Error {
  readonly status: number;
  details?: unknown; 

  constructor(status: number, message: string,details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}