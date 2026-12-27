import { IsString, MaxLength, MinLength } from 'class-validator';

/** The password is asked again, so an unlocked laptop is not enough to delete an account. */
export class DeleteAccountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password: string;
}
