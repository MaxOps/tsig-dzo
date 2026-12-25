declare module 'tibetan-ewts-converter' {
  export class EwtsConverter {
    constructor(options?: Record<string, boolean>);
    to_unicode(str: string, warns?: string[]): string;
    to_ewts(str: string, warns?: string[]): string;
  }
}
