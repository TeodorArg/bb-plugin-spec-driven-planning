import { enErrors } from './en/errors.ts';
import { ruErrors } from './ru/errors.ts';

export const errorMessages = (showRussian = false) => showRussian ? ruErrors : enErrors;
