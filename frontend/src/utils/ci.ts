import type { CiCheck } from '../types/domain';

export type CiTone = 'success' | 'warning' | 'error';

export function describeCi(ci: Pick<CiCheck, 'status' | 'failedChecks'>): {
  tone: CiTone;
  text: string;
} {
  switch (ci.status) {
    case 'passed':
      return { tone: 'success', text: 'CI passou' };
    case 'failed':
      return { tone: 'error', text: `CI falhou: ${ci.failedChecks.join(', ')}` };
    case 'running':
      return { tone: 'warning', text: 'CI em andamento' };
    case 'missing':
      return { tone: 'warning', text: 'Commit sem resultado de CI' };
    case 'unknown':
      return { tone: 'warning', text: 'CI: não foi possível consultar o GitHub' };
  }
}
