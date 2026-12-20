import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";

/** Gelen veriyi şemaya göre denetler; uymazsa 400 (ilk hatanın metni hata kodu olur) */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) throw new BadRequestException(r.error.issues[0]?.message ?? "bad_request");
    return r.data;
  }
}
