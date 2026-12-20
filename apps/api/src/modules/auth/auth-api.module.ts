import { Module } from "@nestjs/common";
import { LiveModule } from "../live/live.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { FIREBASE_KEYS, firebaseKeys, LegacyFirebaseService } from "./legacy-firebase.js";

@Module({
  imports: [LiveModule],
  controllers: [AuthController],
  providers: [AuthService, LegacyFirebaseService, { provide: FIREBASE_KEYS, useFactory: firebaseKeys }],
  exports: [AuthService],
})
export class AuthApiModule {}
