import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import type { PrivateUserKey } from "@npmrungame/shared/privateFields";
import { Public } from "../../common/auth/decorators.js";
import { InternalGuard } from "../../common/auth/internal.guard.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { emailBody, namesBody, saveBody, uidParam, type SaveBody } from "./secrets.dto.js";
import { SecretsService } from "./secrets.service.js";

const Uid = () => Param("uid", new ZodPipe(uidParam));

/** Üyelerin gizli alanları; yalnızca sitenin sunucusu okur ve yazar. Dışarıya kapalı */
@Controller("internal/users")
@Public()
@UseGuards(InternalGuard)
export class SecretsController {
  constructor(@Inject(SecretsService) private readonly secrets: SecretsService) {}

  // Adresler günlüğe düşebilir: e-posta gövdede gelir
  @Post("by-email")
  @HttpCode(200)
  async byEmail(@Body(new ZodPipe(emailBody)) { email }: { email: string }) {
    return { taken: await this.secrets.emailTaken(email) };
  }

  @Post("secrets")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  all(@Body(new ZodPipe(namesBody)) { names }: { names: PrivateUserKey[] }) {
    return this.secrets.readAll(names);
  }

  @Get(":uid/secrets")
  @Header("Cache-Control", "no-store")
  one(@Uid() uid: string) {
    return this.secrets.read(uid);
  }

  @Post(":uid/secrets")
  @HttpCode(200)
  save(@Uid() uid: string, @Body(new ZodPipe(saveBody)) { patch, create }: SaveBody) {
    return this.secrets.save(uid, patch, create);
  }

  /** Hesap silinirken: kullanıcı satırı ve ona bağlı her şey */
  @Delete(":uid")
  @HttpCode(204)
  remove(@Uid() uid: string) {
    return this.secrets.removeUser(uid);
  }
}
