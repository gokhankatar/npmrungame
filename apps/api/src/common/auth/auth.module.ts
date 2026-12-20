import { Global, Module } from "@nestjs/common";
import { FIREBASE_KEYS, firebaseKeys, FirebaseTokenService } from "./firebase-token.service.js";

@Global()
@Module({ providers: [FirebaseTokenService, { provide: FIREBASE_KEYS, useFactory: firebaseKeys }], exports: [FirebaseTokenService] })
export class AuthModule {}
