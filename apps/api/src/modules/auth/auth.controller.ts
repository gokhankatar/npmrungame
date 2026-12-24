import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, Query, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import * as dto from "./auth.dto.js";
import { AuthService } from "./auth.service.js";

type B<T extends z.ZodType> = z.infer<T>;
const Uid = () => Param("uid", new ZodPipe(dto.uidParam));

/** Giriş işlemleri. Yalnızca sitenin sunucusu çağırır: çerezi ve postayı o yönetir (apps/web/server/api/auth) */
@Controller("internal/auth")
@Public()
@UseGuards(InternalGuard)
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post("login") @HttpCode(200)
  login(@Body(new ZodPipe(dto.loginBody)) b: B<typeof dto.loginBody>) {
    return this.auth.login(b);
  }

  /** Tanınmayan cihazdan girişte e-postaya giden kod */
  @Post("login/verify") @HttpCode(200)
  loginVerify(@Body(new ZodPipe(dto.loginVerifyBody)) b: B<typeof dto.loginVerifyBody>) {
    return this.auth.verifyLogin(b);
  }

  @Post("login/resend") @HttpCode(200)
  loginResend(@Body(new ZodPipe(dto.loginResendBody)) { ticket, ...device }: B<typeof dto.loginResendBody>) {
    return this.auth.resendLogin(ticket, device);
  }

  @Post("google") @HttpCode(200)
  google(@Body(new ZodPipe(dto.googleBody)) b: B<typeof dto.googleBody>) {
    return this.auth.google(b);
  }

  @Post("legacy") @HttpCode(200)
  legacy(@Body(new ZodPipe(dto.legacyBody)) { idToken, ...device }: B<typeof dto.legacyBody>) {
    return this.auth.legacy(idToken, device);
  }

  @Post("register/code") @HttpCode(200)
  code(@Body(new ZodPipe(dto.codeBody)) { email, ...device }: B<typeof dto.codeBody>) {
    return this.auth.registerCode(email, device);
  }

  @Post("register/check") @HttpCode(200)
  check(@Body(new ZodPipe(dto.codeCheckBody)) { email, code }: B<typeof dto.codeCheckBody>) {
    return this.auth.checkRegisterCode(email, code);
  }

  @Post("register") @HttpCode(200)
  register(@Body(new ZodPipe(dto.registerBody)) b: B<typeof dto.registerBody>) {
    return this.auth.register(b);
  }

  @Post("forgot") @HttpCode(200)
  async forgot(@Body(new ZodPipe(dto.codeBody)) { email, ...device }: B<typeof dto.codeBody>) {
    return { token: (await this.auth.forgot(email, device))?.token ?? null };
  }

  @Post("reset/info") @HttpCode(200)
  resetInfo(@Body(new ZodPipe(dto.tokenBody)) { token }: B<typeof dto.tokenBody>) {
    return this.auth.resetInfo(token);
  }

  @Post("reset") @HttpCode(204)
  reset(@Body(new ZodPipe(dto.resetBody)) { token, password, ...device }: B<typeof dto.resetBody>) {
    return this.auth.reset(token, password, device);
  }

  @Post("refresh") @HttpCode(200)
  refresh(@Body(new ZodPipe(dto.refreshBody)) { token, ...device }: B<typeof dto.refreshBody>) {
    return this.auth.refresh(token, device);
  }

  @Post("logout") @HttpCode(204)
  logout(@Body(new ZodPipe(dto.tokenBody)) { token }: B<typeof dto.tokenBody>) {
    return this.auth.logout(token);
  }

  @Post("verify") @HttpCode(200) @Header("Cache-Control", "no-store")
  async verify(@Body(new ZodPipe(dto.accessBody)) { accessToken }: B<typeof dto.accessBody>) {
    const user = await this.auth.verify(accessToken);
    if (!user) throw new UnauthorizedException("unauthorized");
    return user;
  }

  @Post("handoff/finish") @HttpCode(200)
  finish(@Body(new ZodPipe(dto.handoffFinishBody)) b: B<typeof dto.handoffFinishBody>) {
    return this.auth.finishHandoff(b);
  }

  @Post(":uid/handoff") @HttpCode(200)
  handoff(@Uid() uid: string, @Body(new ZodPipe(dto.handoffBody)) { challenge }: B<typeof dto.handoffBody>) {
    return this.auth.handoff(uid, challenge);
  }

  @Post(":uid/password") @HttpCode(204)
  password(@Uid() uid: string, @Body(new ZodPipe(dto.passwordBody)) b: B<typeof dto.passwordBody>) {
    return this.auth.changePassword(uid, b);
  }

  /** Yönetim paneli: masaüstü uygulamasını kullanan üyeler */
  @Get("desktop-users") @Header("Cache-Control", "no-store")
  desktopUsers() {
    return this.auth.desktopUsers();
  }

  @Get(":uid/devices") @Header("Cache-Control", "no-store")
  devices(@Uid() uid: string, @Query("sid", new ZodPipe(dto.sidParam)) sid: string) {
    return this.auth.devices(uid, sid);
  }

  @Delete(":uid/devices/:id") @HttpCode(204)
  closeDevice(@Uid() uid: string, @Param("id", new ZodPipe(dto.sidParam)) id: string) {
    return this.auth.closeDevice(uid, id);
  }

  /** Bütün cihazlardan çıkış (bu cihaz dahil) */
  @Delete(":uid/devices") @HttpCode(204)
  closeAll(@Uid() uid: string) {
    return this.auth.signOutAll(uid);
  }

  /** Hesabı ve üyenin bütün verisini siler (site sahibi onayladıktan sonra site sunucusu çağırır) */
  @Delete(":uid") @HttpCode(200)
  deleteAccount(@Uid() uid: string) {
    return this.auth.deleteAccount(uid);
  }
}
