import { AppError } from '../utils/AppError.js';

/**
 * Validates req[source] against a Joi schema, stripping unknown fields to prevent mass assignment.
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const { value, error } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const details = error.details.map((d) => ({
        field: d.path.join('.'),
        message: d.message,
      }));
      return next(
        new AppError('Validation failed', {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          details,
        }),
      );
    }

    req[source] = value;
    return next();
  };
}
