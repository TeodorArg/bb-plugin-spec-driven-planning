import { projects as en } from './en/projects';
import { projects as ru } from './ru/projects';

export function projectText(showRussian: boolean) {
  return showRussian ? ru : en;
}
