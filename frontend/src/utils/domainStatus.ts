import type { AppEnvironment } from '../types/domain';

export interface DomainNotice {
  type: 'info' | 'error';
  text: string;
}

type DomainFields = Pick<
  AppEnvironment,
  'domain' | 'currentVersion' | 'publishedDomain' | 'domainError'
>;

/** O que avisar sobre o endereço do ambiente; null quando ele está publicado. */
export function getDomainNotice(env: DomainFields): DomainNotice | null {
  const { domain, currentVersion, publishedDomain, domainError } = env;
  if (domainError) {
    const stillLive =
      publishedDomain && publishedDomain !== domain
        ? ` Enquanto isso, https://${publishedDomain} continua no ar.`
        : '';
    return {
      type: 'error',
      text: `O domínio não foi publicado: ${domainError} Corrija e faça o deploy de novo.${stillLive}`,
    };
  }
  if (publishedDomain === domain) return null;
  if (publishedDomain) {
    return {
      type: 'info',
      text: `O novo endereço vale a partir do próximo deploy. Até lá, use https://${publishedDomain}.`,
    };
  }
  return {
    type: 'info',
    text: currentVersion
      ? 'O endereço será publicado no próximo deploy.'
      : 'O endereço abre depois do primeiro deploy.',
  };
}
