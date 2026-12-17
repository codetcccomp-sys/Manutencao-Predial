import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  // Sem isto, a árvore de um teste sobrevive para o seguinte e uma busca por
  // texto acha o elemento do teste anterior — o pior tipo de falso positivo,
  // porque passa.
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

// Os dois aparecem no caminho de download de arquivo (relatórios e anexos). Até o jsdom 30 eles
// não existiam; no 31 existem, mas o do Vitest não lê o Blob do jsdom ("cannot read the bytes of
// a jsdom Blob"). Simulados sempre: o teste confere o nome e o clique, não os bytes.
URL.createObjectURL = vi.fn(() => 'blob:teste');
URL.revokeObjectURL = vi.fn();

// O jsdom 31 passou a ter `matchMedia`, que responde "não" a tudo: sem isto, as animações
// rodariam em todo teste e o número animado apareceria como 0. O ambiente de teste continua sem
// ele, como até o 30; quem precisa de uma preferência a define no próprio teste.
delete window.matchMedia;
