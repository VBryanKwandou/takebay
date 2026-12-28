export type Locale = "en" | "id" | "es" | "ja" | "de";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "EN",
  id: "ID",
  es: "ES",
  ja: "JA",
  de: "DE",
};

export interface Dict {
  nav_workflow: string;
  nav_clipper: string;
  nav_mcp: string;
  nav_verify: string;
  nav_open_studio: string;
  hero_kicker: string;
  hero_title: string;
  hero_sub: string;
  hero_cta_studio: string;
  hero_cta_clipper: string;
  hero_copy_cmd: string;
  hero_copied: string;
  hero_caption: string;
  walk_eyebrow: string;
  walk_title: string;
  walk_sub: string;
  wb_eyebrow: string;
  wb_title: string;
  wb_tab_rough: string;
  wb_tab_clipper: string;
  wb_tab_talk: string;
  wb_tab_audio: string;
  wb_tab_mcp: string;
  wb_tab_export: string;
  mcp_eyebrow: string;
  mcp_title: string;
  mcp_sub: string;
  mcp_new_room: string;
  verify_eyebrow: string;
  verify_title: string;
  verify_sub: string;
  verify_btn: string;
  footer_note: string;
  studio_live: string;
  studio_local: string;
  studio_export: string;
  studio_mcp: string;
  studio_seal: string;
}

export const DICTIONARIES: Record<Locale, Dict> = {
  en: {
    nav_workflow: "Workflow",
    nav_clipper: "Clipper",
    nav_mcp: "MCP Hub",
    nav_verify: "Verify",
    nav_open_studio: "Open Studio",
    hero_kicker: "Streamable HTTP MCP · Real-time multi-agent studio",
    hero_title: "Direct the cut. Watch agents slice it live.",
    hero_sub:
      "Connect Antigravity, Claude Code, Cursor, or Codex directly to a CapCut-style browser timeline. Run rough cuts, pull up to 30 vertical shorts, inspect frame bounds, and export to Premiere, Resolve, Avid, or CapCut.",
    hero_cta_studio: "Open Live Studio",
    hero_cta_clipper: "Launch AI Clipper",
    hero_copy_cmd: "Copy MCP URL",
    hero_copied: "Copied",
    hero_caption: "Live preview running the shared timeline reducer. Five crew cursors move on every edit.",
    walk_eyebrow: "Walkthrough",
    walk_title: "Captured from the running editor.",
    walk_sub: "Full 1080p pass through the live studio, multi-agent cuts, AI Clipper, and Streamable HTTP MCP calls.",
    wb_eyebrow: "Workbench",
    wb_title: "Every editing tool in one browser tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Edit by Talking",
    wb_tab_audio: "Captions & Music",
    wb_tab_mcp: "32 MCP Tools",
    wb_tab_export: "NLE Exports",
    mcp_eyebrow: "Universal MCP",
    mcp_title: "One HTTP endpoint for every agent.",
    mcp_sub: "Provision a room to receive a scoped Streamable HTTP MCP URL. No local Python install required.",
    mcp_new_room: "Create live room",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Check an export seal on-chain.",
    verify_sub: "Drop a project JSON or paste a Devnet Memo signature to confirm the SHA-256 hash matches the timeline revision.",
    verify_btn: "Verify signature",
    footer_note: "Takebay runs local-first rendering with optional Neon Postgres room sync and Solana Devnet Memo seals.",
    studio_live: "Live sync",
    studio_local: "Local mode",
    studio_export: "Export",
    studio_mcp: "MCP",
    studio_seal: "Seal",
  },
  id: {
    nav_workflow: "Alur",
    nav_clipper: "Clipper",
    nav_mcp: "MCP Hub",
    nav_verify: "Verifikasi",
    nav_open_studio: "Buka Studio",
    hero_kicker: "Streamable HTTP MCP · Studio multi-agen real-time",
    hero_title: "Arahkan potongan. Lihat agen mengedit langsung.",
    hero_sub:
      "Sambungkan Antigravity, Claude Code, Cursor, atau Codex langsung ke timeline bergaya CapCut di browser. Jalankan rough cut, tarik sampai 30 short vertikal, cek tumpang tindih frame, lalu ekspor ke Premiere, Resolve, Avid, atau CapCut.",
    hero_cta_studio: "Buka Studio Live",
    hero_cta_clipper: "Buka AI Clipper",
    hero_copy_cmd: "Salin URL MCP",
    hero_copied: "Tersalin",
    hero_caption: "Pratinjau aktif memakai reducer timeline yang sama. Lima kursor agen bergerak tiap kali ada perubahan.",
    walk_eyebrow: "Video Demo",
    walk_title: "Direkam dari editor yang berjalan.",
    walk_sub: "Rekaman 1080p studio live, potongan multi-agen, AI Clipper, dan panggilan MCP Streamable HTTP.",
    wb_eyebrow: "Meja Kerja",
    wb_title: "Semua alat edit dalam satu tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Edit via Teks",
    wb_tab_audio: "Caption & Musik",
    wb_tab_mcp: "32 Tool MCP",
    wb_tab_export: "Ekspor NLE",
    mcp_eyebrow: "MCP Universal",
    mcp_title: "Satu alamat HTTP untuk semua agen.",
    mcp_sub: "Buat ruang baru untuk mendapatkan URL MCP Streamable HTTP khusus ruang tersebut tanpa instal Python lokal.",
    mcp_new_room: "Buat ruang live",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Periksa segel ekspor di rantai.",
    verify_sub: "Taruh JSON proyek atau tempel signature Memo Devnet untuk mencocokkan hash SHA-256 revisi timeline.",
    verify_btn: "Periksa signature",
    footer_note: "Takebay merender langsung di browser dengan opsi sinkronisasi Neon Postgres dan segel Memo Solana Devnet.",
    studio_live: "Sinkron live",
    studio_local: "Mode lokal",
    studio_export: "Ekspor",
    studio_mcp: "MCP",
    studio_seal: "Segel",
  },
  es: {
    nav_workflow: "Flujo",
    nav_clipper: "Clipper",
    nav_mcp: "MCP Hub",
    nav_verify: "Verificar",
    nav_open_studio: "Abrir Estudio",
    hero_kicker: "Streamable HTTP MCP · Estudio multi-agente en vivo",
    hero_title: "Dirige el corte. Mira a los agentes editar en vivo.",
    hero_sub:
      "Conecta Antigravity, Claude Code, Cursor o Codex a una linea de tiempo estilo CapCut. Haz rough cuts, genera hasta 30 shorts verticales y exporta a Premiere, Resolve, Avid o CapCut.",
    hero_cta_studio: "Abrir Estudio",
    hero_cta_clipper: "Abrir Clipper",
    hero_copy_cmd: "Copiar URL MCP",
    hero_copied: "Copiado",
    hero_caption: "Vista previa real sobre el mismo motor de timeline. Cinco cursores se mueven en cada cambio.",
    walk_eyebrow: "Demostracion",
    walk_title: "Grabado desde el editor real.",
    walk_sub: "Recorrido 1080p por el estudio, cortes multi-agente, Clipper y llamadas MCP en vivo.",
    wb_eyebrow: "Panel",
    wb_title: "Todas las herramientas en una pestana.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Editar hablando",
    wb_tab_audio: "Subtitulos y Musica",
    wb_tab_mcp: "32 Herramientas",
    wb_tab_export: "Exportar NLE",
    mcp_eyebrow: "MCP Universal",
    mcp_title: "Un punto HTTP para cada agente.",
    mcp_sub: "Crea una sala para recibir tu URL Streamable HTTP MCP sin instalar Python.",
    mcp_new_room: "Crear sala",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Verifica un sello en cadena.",
    verify_sub: "Pega una firma Memo de Devnet para confirmar que el hash SHA-256 coincide.",
    verify_btn: "Verificar firma",
    footer_note: "Takebay renderiza en el navegador con sincronizacion Neon Postgres y sellos Memo en Solana Devnet.",
    studio_live: "En vivo",
    studio_local: "Local",
    studio_export: "Exportar",
    studio_mcp: "MCP",
    studio_seal: "Sellar",
  },
  ja: {
    nav_workflow: "ワークフロー",
    nav_clipper: "クリッパー",
    nav_mcp: "MCP Hub",
    nav_verify: "検証",
    nav_open_studio: "スタジオを開く",
    hero_kicker: "Streamable HTTP MCP · リアルタイム編集スタジオ",
    hero_title: "編集を指示し、エージェントのカットを見る。",
    hero_sub:
      "Antigravity、Claude Code、Cursor、CodexをCapCut風タイムラインに直接接続。ラフカット、最大30本のショート生成、Premiere/Resolve/CapCut書き出しに対応。",
    hero_cta_studio: "スタジオを開く",
    hero_cta_clipper: "AIクリッパー",
    hero_copy_cmd: "MCP URLコピー",
    hero_copied: "コピー済",
    hero_caption: "共有タイムラインエンジン上で5つのエージェントカーソルが動作。",
    walk_eyebrow: "ウォークスルー",
    walk_title: "実稼働エディタの収録映像。",
    walk_sub: "1080pでのライブスタジオ、複数エージェント編集、クリッパー、MCP呼び出し。",
    wb_eyebrow: "ワークベンチ",
    wb_title: "すべての編集機能を1タブに。",
    wb_tab_rough: "ラフカット",
    wb_tab_clipper: "AIクリッパー",
    wb_tab_talk: "チャット編集",
    wb_tab_audio: "字幕と音楽",
    wb_tab_mcp: "32 MCPツール",
    wb_tab_export: "NLE書き出し",
    mcp_eyebrow: "ユニバーサルMCP",
    mcp_title: "全エージェント共通のHTTPエンドポイント。",
    mcp_sub: "ルームを作成して専用のStreamable HTTP MCP URLを取得。",
    mcp_new_room: "ルーム作成",
    verify_eyebrow: "Solana Devnet",
    verify_title: "エクスポート署名を検証。",
    verify_sub: "Devnet Memo署名を入力し、SHA-256ハッシュの一致を確認。",
    verify_btn: "検証する",
    footer_note: "ブラウザ描画、Neon Postgres同期、Solana Devnet Memo記録に対応。",
    studio_live: "同期中",
    studio_local: "ローカル",
    studio_export: "書き出し",
    studio_mcp: "MCP",
    studio_seal: "記録",
  },
  de: {
    nav_workflow: "Ablauf",
    nav_clipper: "Clipper",
    nav_mcp: "MCP Hub",
    nav_verify: "Prufen",
    nav_open_studio: "Studio offnen",
    hero_kicker: "Streamable HTTP MCP · Echtzeit-Mehragenten-Studio",
    hero_title: "Schnitt vorgeben. Agenten live schneiden sehen.",
    hero_sub:
      "Verbinde Antigravity, Claude Code, Cursor oder Codex direkt mit einer CapCut-ahnlichen Browser-Timeline. Rough Cuts, bis zu 30 vertikale Shorts und Export zu Premiere, Resolve, Avid oder CapCut.",
    hero_cta_studio: "Studio offnen",
    hero_cta_clipper: "AI Clipper",
    hero_copy_cmd: "MCP URL kopieren",
    hero_copied: "Kopiert",
    hero_caption: "Echte Vorschau auf derselben Timeline-Engine. Funf Cursor bewegen sich bei jedem Schritt.",
    walk_eyebrow: "Video-Tour",
    walk_title: "Aus dem laufenden Editor aufgenommen.",
    walk_sub: "1080p-Durchlauf durch Live-Studio, Mehragenten-Schnitte, Clipper und MCP-Aufrufe.",
    wb_eyebrow: "Werkbank",
    wb_title: "Alle Schnittwerkzeuge in einem Tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Per Text schneiden",
    wb_tab_audio: "Untertitel & Musik",
    wb_tab_mcp: "32 MCP-Tools",
    wb_tab_export: "NLE-Export",
    mcp_eyebrow: "Universelles MCP",
    mcp_title: "Ein HTTP-Endpunkt fur jeden Agenten.",
    mcp_sub: "Raum erstellen und eine eigene Streamable HTTP MCP-URL erhalten.",
    mcp_new_room: "Raum erstellen",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Export-Siegel on-chain prufen.",
    verify_sub: "Devnet-Memo-Signatur einfugen und SHA-256-Hash abgleichen.",
    verify_btn: "Signatur prufen",
    footer_note: "Browser-Rendering mit optionalem Neon-Postgres-Sync und Solana-Devnet-Memo.",
    studio_live: "Live-Sync",
    studio_local: "Lokal",
    studio_export: "Export",
    studio_mcp: "MCP",
    studio_seal: "Siegel",
  },
};
