import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../lib/httpError.js";

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "This address does not exist." });
};

// Last middleware. Every error ends here and leaves as clean JSON.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join(".") || "(input)",
      message: issue.message,
    }));
    res.status(400).json({ error: "Some fields are missing or invalid.", details });
    return;
  }


  // Body is not valid JSON
  if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: "The request body is not valid JSON." });
    return;
  }

  // Unknown problem: log it for us, say nothing technical to the caller.
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
};
