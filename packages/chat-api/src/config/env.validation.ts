import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  APP_PORT: Joi.number().default(3000),
  CORS_ORIGINS: Joi.string().required(),

  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().required(),

  S3_ENDPOINT: Joi.string().required(),
  S3_PUBLIC_ENDPOINT: Joi.string().required(),
  S3_REGION: Joi.string().default('us-east-1'),
  S3_ACCESS_KEY: Joi.string().required(),
  S3_SECRET_KEY: Joi.string().required(),
  S3_BUCKET: Joi.string().required(),
  S3_FORCE_PATH_STYLE: Joi.boolean().default(true),
  MAX_FILE_SIZE_BYTES: Joi.number().default(26214400),
  S3_PRESIGNED_EXPIRES: Joi.number().default(300),

  KEYCLOAK_ISSUER: Joi.string().required(),
  KEYCLOAK_JWKS_URI: Joi.string().required(),

  // EXTERNAL_OAUTH_ENABLED: Joi.boolean().default(false),
  // EXTERNAL_OAUTH_ISSUER: Joi.string().when("EXTERNAL_OAUTH_ENABLED", {
  //   is: true,
  //   then: Joi.required(),
  // }),
  // EXTERNAL_OAUTH_ALG: Joi.string().valid("RS256", "HS256").default("RS256"),
  // EXTERNAL_OAUTH_JWKS_URI: Joi.string().when("EXTERNAL_OAUTH_ALG", {
  //   is: "RS256",
  //   then: Joi.optional(),
  // }),
  // EXTERNAL_OAUTH_SECRET: Joi.string().when("EXTERNAL_OAUTH_ALG", {
  //   is: "HS256",
  //   then: Joi.required(),
  // }),
  EXTERNAL_OAUTH_ENABLED: Joi.boolean().default(false),
  EXTERNAL_OAUTH_ISSUER: Joi.string().allow('').optional(),
  EXTERNAL_OAUTH_ALG: Joi.string().valid('RS256', 'HS256').default('HS256'),
  EXTERNAL_OAUTH_JWKS_URI: Joi.string().allow('').optional(),
  EXTERNAL_OAUTH_SECRET: Joi.string().when('EXTERNAL_OAUTH_ENABLED', {
    is: true,
    then: Joi.when('EXTERNAL_OAUTH_ALG', {
      is: 'HS256',
      then: Joi.required(),
      otherwise: Joi.optional(),
    }),
    otherwise: Joi.optional(),
  }),
  EXTERNAL_OAUTH_SECRET_BASE64: Joi.boolean().default(false),

  DEFAULT_LANGUAGE: Joi.string().default('ru'),
  SUPPORTED_LANGUAGES: Joi.string().default('ru,en'),
  MAX_GROUP_MEMBERS: Joi.number().default(200),
});
