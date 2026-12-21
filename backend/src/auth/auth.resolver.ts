import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import { IsEmail } from 'class-validator';
import { Field, InputType } from '@nestjs/graphql';
import { Public } from '../common/auth.decorators.js';
import { AuthPayload, LoginInput, RegisterInput, ResetPasswordInput } from './auth.dto.js';
import { AuthService } from './auth.service.js';

@InputType()
export class ForgotPasswordInput {
  @Field()
  @IsEmail()
  email: string;
}

const STRICT = { default: { limit: 10, ttl: 60_000 } };

@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(STRICT)
  @Mutation(() => AuthPayload)
  register(@Args('input') input: RegisterInput) {
    return this.auth.register(input);
  }

  @Public()
  @Throttle(STRICT)
  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput) {
    return this.auth.login(input);
  }

  @Public()
  @Throttle(STRICT)
  @Mutation(() => Boolean)
  async requestPasswordReset(@Args('input') input: ForgotPasswordInput) {
    await this.auth.requestPasswordReset(input.email);
    return true;
  }

  @Public()
  @Throttle(STRICT)
  @Mutation(() => Boolean)
  async resetPassword(@Args('input') input: ResetPasswordInput) {
    await this.auth.resetPassword(input.token, input.newPassword);
    return true;
  }
}
