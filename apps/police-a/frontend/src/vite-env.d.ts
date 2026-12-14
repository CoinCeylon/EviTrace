/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_INSTITUTION_ID?: string;
  readonly VITE_INSTITUTION_NAME?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_PEER_INSTITUTIONS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
