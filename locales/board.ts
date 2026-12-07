import { createContext, useContext } from 'react';
import { en } from './en/board';
import { ru } from './ru/board';

const messages = { en, ru };
export const BoardLanguage = createContext<keyof typeof messages>('en');

export function useBoardLocale() {
  return useContext(BoardLanguage);
}

export function useBoardCopy() {
  return messages[useBoardLocale()];
}
