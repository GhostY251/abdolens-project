import type { Role } from "../../generated/prisma/enums.js";

declare global {
  namespace Express {
    interface Request {
      staff?: {
        id: string;
        staffCode: string;
        fullName: string;
        role: Role;
      };
      // Raw claims from the current token. Logout needs jti + exp to revoke
      // exactly this token, so we keep them instead of discarding them.
      tokenClaims?: {
        jti: string;
        sub: string;
        exp: number;
      };
    }
  }
}

export {};