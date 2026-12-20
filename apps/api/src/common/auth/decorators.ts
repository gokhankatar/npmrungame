import { createParamDecorator, SetMetadata, type ExecutionContext } from "@nestjs/common";
import type { AuthUser } from "./firebase-token.service.js";

export const IS_PUBLIC = "isPublic";
/** Her uç varsayılan olarak giriş ister; herkese açık olan açıkça işaretlenir. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest<{ user: AuthUser }>().user
);
