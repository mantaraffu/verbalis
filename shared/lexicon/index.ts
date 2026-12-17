import type { AppLanguage } from '../types';
import type { LanguagePack } from './types';
import { italianPack } from './it';
import { englishPack } from './en';

export const LANGUAGE_PACKS: Record<AppLanguage, LanguagePack> = {
  it: italianPack,
  en: englishPack,
};

export function getLanguagePack(language: string): LanguagePack {
  return LANGUAGE_PACKS[language as AppLanguage] ?? italianPack;
}

export function supportedLanguages(): { code: AppLanguage; label: string; speechCode: string }[] {
  return Object.values(LANGUAGE_PACKS).map((pack) => ({
    code: pack.code as AppLanguage,
    label: pack.label,
    speechCode: pack.speechCode,
  }));
}

export type { LanguagePack, LexiconEntry } from './types';
