import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';

export class RequestUploadUrlDto {
  @IsString()
  @IsNotEmpty()
  contentType: string; // например: 'application/octet-stream' (так как файл зашифрован)

  @IsInt()
  @Min(1)
  @Max(104_857_600) // Жесткий верхний потолок 100 МБ (дополнительно проверяется через .env)
  sizeBytes: number;
}
