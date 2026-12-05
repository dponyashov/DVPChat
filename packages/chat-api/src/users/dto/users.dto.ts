import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SetupKeysDto {
  @IsString()
  @IsNotEmpty()
  publicKey: string;

  @IsString()
  @IsNotEmpty()
  encryptedPrivateKey: string;

  @IsString()
  @IsNotEmpty()
  keySalt: string;

  @IsOptional()
  @IsBoolean()
  hasCustomPin?: boolean;
}

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @IsIn(['ru', 'en']) // Можно расширить при добавлении языков
  language?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  displayName?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;
}
