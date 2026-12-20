import { Controller, Get } from "@nestjs/common";
import { CurrentUser } from "../../common/auth/decorators.js";
import type { AuthUser } from "../../common/auth/firebase-token.service.js";

@Controller("users")
export class UsersController {
  /** Giriş zincirini doğrulayan uç; profil Aşama 3'te veritabanından gelecek. */
  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return { uid: user.uid, email: user.email, emailVerified: user.emailVerified };
  }
}
