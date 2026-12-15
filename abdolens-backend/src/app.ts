import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { authRouter } from "./module/auth/auth.routes.js";
import { labRouter } from "./module/lab/lab.routes.js";
import { nurseRouter } from "./module/nurse/nurse.routes.js";
import { doctorRouter } from "./module/doctor/doctor.routes.js";
import { patientsRouter } from "./module/patients/patients.routes.js";
import { radiologyRouter } from "./module/radiology/radiology.routes.js";

export const app = express();

app.use(helmet());
// The browser apps that may call this API. In development any http://localhost:<port> is
// allowed too, so the 5 Angular apps (ports 4200-4204) work without touching .env.
const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) => origin.trim());
app.use(
  cors({
    origin: (origin, done) => {
      const ok =
        !origin ||
        allowedOrigins.includes(origin) ||
        (env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
      done(null, ok);
    },
  }),
);
// morgan prints one line per request. It never prints the body, so passwords are safe.
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json({ limit: "100kb" }));

// Is the server alive and can it reach the database?
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "database_unreachable" });
  }
});

app.use("/auth", authRouter);
app.use("/nurse", nurseRouter); // nurse-only: the Save button, nothing else
app.use("/lab", labRouter); // lab-only: queue, results, bays, downgrade, forward
app.use("/radiology", radiologyRouter); // radiology-only: queue, reports, sign, done, downgrade
app.use("/doctor", doctorRouter); // doctor-only: queue, case, take, request radiology, decision, history
app.use("/", patientsRouter); // lab/doctor: search, history (+ the old shared queue, doctor only)

app.use(notFound);
app.use(errorHandler);