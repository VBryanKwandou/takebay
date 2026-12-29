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
  nav_home: string;
  hero_kicker: string;
  hero_title: string;
  hero_sub: string;
  hero_cta_studio: string;
  hero_cta_clipper: string;
  hero_copy_cmd: string;
  hero_copied: string;
  hero_caption: string;
  mini_active_cursors: string;
  mini_pause: string;
  mini_play: string;
  mini_crew_log: string;
  mini_captioner_live: string;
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
  wb_rough_title: string;
  wb_rough_desc: string;
  wb_rough_cta: string;
  wb_clip_title: string;
  wb_clip_desc: string;
  wb_clip_cta: string;
  wb_talk_title: string;
  wb_talk_desc: string;
  wb_talk_hint: string;
  wb_mcp_placeholder: string;
  wb_exp_format: string;
  wb_exp_opens: string;
  wb_exp_carries: string;
  mcp_eyebrow: string;
  mcp_title: string;
  mcp_sub: string;
  mcp_new_room: string;
  mcp_creating: string;
  mcp_open_playground: string;
  mcp_open_room: string;
  mcp_config_label: string;
  mcp_hub_kicker: string;
  mcp_hub_title: string;
  mcp_hub_sub: string;
  mcp_provision_btn: string;
  mcp_new_room_btn: string;
  mcp_client_config: string;
  mcp_copy: string;
  mcp_live_call: string;
  mcp_sending: string;
  mcp_call_prefix: string;
  mcp_bridge_note: string;
  clip_kicker: string;
  clip_title: string;
  clip_sub: string;
  clip_url_placeholder: string;
  clip_shorts_unit: string;
  clip_rank_btn: string;
  clip_open_studio: string;
  clip_upload_btn: string;
  verify_eyebrow: string;
  verify_title: string;
  verify_sub: string;
  verify_placeholder: string;
  verify_file_btn: string;
  verify_btn: string;
  verify_checking: string;
  verify_hash_label: string;
  verify_hash_match: string;
  verify_hash_mismatch: string;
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
    nav_home: "Home",
    hero_kicker: "Streamable HTTP MCP · Real-time multi-agent studio",
    hero_title: "Direct the cut. Watch agents slice it live.",
    hero_sub:
      "Connect Antigravity, Claude Code, Cursor, or Codex directly to a CapCut-style browser timeline. Run rough cuts, pull up to 30 vertical shorts, inspect frame bounds, and export to Premiere, Resolve, Avid, or CapCut.",
    hero_cta_studio: "Open Live Studio",
    hero_cta_clipper: "Launch AI Clipper",
    hero_copy_cmd: "Copy MCP URL",
    hero_copied: "Copied",
    hero_caption: "Live preview running the shared timeline reducer. Five crew cursors move on every edit.",
    mini_active_cursors: "active cursors",
    mini_pause: "Pause",
    mini_play: "Play",
    mini_crew_log: "Crew Log",
    mini_captioner_live: "Captioner · live",
    walk_eyebrow: "Walkthrough",
    walk_title: "Captured from the running editor.",
    walk_sub: "Full 1080p pass through the live studio, multi-agent cuts, AI Clipper, and Streamable HTTP MCP calls.",
    wb_eyebrow: "Workbench",
    wb_title: "Every editing tool in one browser tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Edit by Talking",
    wb_tab_audio: "Captions & Music",
    wb_tab_mcp: "36 MCP Tools",
    wb_tab_export: "NLE Exports",
    wb_rough_title: "Automated take logging and assembly",
    wb_rough_desc:
      "Drop raw multi-take recordings. Logger indexes spoken words and camera angles, Director picks the strongest take, Editor cuts dead air, and Captioner syncs word-level subtitles onto T1.",
    wb_rough_cta: "Open rough cut room",
    wb_clip_title: "Up to 30 vertical shorts from one recording",
    wb_clip_desc:
      "Rank long interviews, streams, or podcasts by hook score. Convert any candidate directly into a 9:16 sequence tab with framing, hook title, synced captions, and music bed.",
    wb_clip_cta: "Open AI Clipper",
    wb_talk_title: "Click words to cut or prompt the crew",
    wb_talk_desc:
      "Every edit updates the shared timeline reducer. Click any filler word on the right to strike it from the playback transcript, or type plain language commands inside Studio.",
    wb_talk_hint: "Click a word to toggle cut",
    wb_mcp_placeholder: "Filter 36 MCP tools (e.g. ffmpeg, import, auto_edit, shorts)",
    wb_exp_format: "Format",
    wb_exp_opens: "Opens in",
    wb_exp_carries: "Carries over",
    mcp_eyebrow: "Universal MCP",
    mcp_title: "One HTTP endpoint for every agent.",
    mcp_sub: "Provision a room to receive a scoped Streamable HTTP MCP URL. No local Python install required.",
    mcp_new_room: "Create live room",
    mcp_creating: "Creating...",
    mcp_open_playground: "Open MCP Playground",
    mcp_open_room: "Open room",
    mcp_config_label: "Antigravity / Cursor / Claude JSON",
    mcp_hub_kicker: "Streamable HTTP MCP 2025-03-26",
    mcp_hub_title: "Universal MCP Playground",
    mcp_hub_sub:
      "Create a room, attach Antigravity, Claude Code, Cursor, or Codex, and run live JSON-RPC tool calls against the shared timeline.",
    mcp_provision_btn: "Provision Live Room",
    mcp_new_room_btn: "New Room",
    mcp_client_config: "Client Configuration",
    mcp_copy: "Copy",
    mcp_live_call: "Live Tool Call",
    mcp_sending: "Sending...",
    mcp_call_prefix: "Call",
    mcp_bridge_note: "Endpoint supports HTTP Streamable JSON-RPC and the zero-dependency stdio bridge at",
    clip_kicker: "Long-to-short engine",
    clip_title: "Pull up to 30 vertical shorts",
    clip_sub: "Score hooks across multi-take dialogue, pick caption look, and push selected cuts directly into a live Studio room.",
    clip_url_placeholder: "Paste video URL or leave blank to use sample multi-take",
    clip_shorts_unit: "shorts",
    clip_rank_btn: "Rank hooks",
    clip_open_studio: "Open in Live Studio",
    clip_upload_btn: "Upload local video",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Check an export seal on-chain.",
    verify_sub: "Drop a project JSON or paste a Devnet Memo signature to confirm the SHA-256 hash matches the timeline revision.",
    verify_placeholder: "Paste Solana Devnet transaction signature",
    verify_file_btn: "Check file SHA-256",
    verify_btn: "Verify signature",
    verify_checking: "Checking...",
    verify_hash_label: "Local file SHA-256:",
    verify_hash_match: "Hash matches on-chain Memo record.",
    verify_hash_mismatch: "Hash does not match the on-chain Memo record.",
    footer_note: "Takebay runs local-first browser rendering with Cloudflare Durable Objects room sync and Solana Devnet Memo seals.",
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
    nav_home: "Beranda",
    hero_kicker: "Streamable HTTP MCP · Studio multi-agen real-time",
    hero_title: "Arahkan potongan. Lihat agen mengedit langsung.",
    hero_sub:
      "Sambungkan Antigravity, Claude Code, Cursor, atau Codex langsung ke timeline bergaya CapCut di browser. Jalankan rough cut, tarik sampai 30 short vertikal, cek tumpang tindih frame, lalu ekspor ke Premiere, Resolve, Avid, atau CapCut.",
    hero_cta_studio: "Buka Studio Live",
    hero_cta_clipper: "Buka AI Clipper",
    hero_copy_cmd: "Salin URL MCP",
    hero_copied: "Tersalin",
    hero_caption: "Pratinjau aktif memakai reducer timeline yang sama. Lima kursor agen bergerak tiap kali ada perubahan.",
    mini_active_cursors: "kursor aktif",
    mini_pause: "Jeda",
    mini_play: "Putar",
    mini_crew_log: "Log Kru",
    mini_captioner_live: "Captioner · aktif",
    walk_eyebrow: "Video Demo",
    walk_title: "Direkam dari editor yang berjalan.",
    walk_sub: "Rekaman 1080p studio live, potongan multi-agen, AI Clipper, dan panggilan MCP Streamable HTTP.",
    wb_eyebrow: "Meja Kerja",
    wb_title: "Semua alat edit dalam satu tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Edit via Teks",
    wb_tab_audio: "Caption & Musik",
    wb_tab_mcp: "36 Tool MCP",
    wb_tab_export: "Ekspor NLE",
    wb_rough_title: "Pencatatan take dan perakitan otomatis",
    wb_rough_desc:
      "Masukkan rekaman multi-take mentah. Logger mencatat kata dan sudut kamera, Director memilih take terkuat, Editor membuang jeda kosong, dan Captioner menyusun subtitel per kata di T1.",
    wb_rough_cta: "Buka ruang rough cut",
    wb_clip_title: "Hingga 30 short vertikal dari satu rekaman",
    wb_clip_desc:
      "Beri skor hook pada wawancara, stream, atau podcast panjang. Ubah kandidat terpilih menjadi tab sequence 9:16 lengkap dengan framing, judul hook, caption sinkron, dan musik.",
    wb_clip_cta: "Buka AI Clipper",
    wb_talk_title: "Klik kata untuk memotong atau ketik perintah",
    wb_talk_desc:
      "Tiap suntingan memperbarui reducer timeline bersama. Klik kata pengisi di kanan untuk mencoretnya dari transkrip, atau ketik perintah langsung di dalam Studio.",
    wb_talk_hint: "Klik kata untuk potong atau pulihkan",
    wb_mcp_placeholder: "Saring 36 tool MCP (contoh: ffmpeg, import, auto_edit, shorts)",
    wb_exp_format: "Format",
    wb_exp_opens: "Dibuka di",
    wb_exp_carries: "Data terbawa",
    mcp_eyebrow: "MCP Universal",
    mcp_title: "Satu alamat HTTP untuk semua agen.",
    mcp_sub: "Buat ruang baru untuk mendapatkan URL MCP Streamable HTTP khusus ruang tersebut tanpa instal Python lokal.",
    mcp_new_room: "Buat ruang live",
    mcp_creating: "Membuat...",
    mcp_open_playground: "Buka MCP Playground",
    mcp_open_room: "Buka ruang",
    mcp_config_label: "JSON Antigravity / Cursor / Claude",
    mcp_hub_kicker: "Streamable HTTP MCP 2025-03-26",
    mcp_hub_title: "MCP Playground Universal",
    mcp_hub_sub:
      "Buat ruang baru, sambungkan Antigravity, Claude Code, Cursor, atau Codex, lalu jalankan panggilan JSON-RPC langsung ke timeline bersama.",
    mcp_provision_btn: "Buat Ruang Live",
    mcp_new_room_btn: "Ruang Baru",
    mcp_client_config: "Konfigurasi Klien",
    mcp_copy: "Salin",
    mcp_live_call: "Uji Tool Langsung",
    mcp_sending: "Mengirim...",
    mcp_call_prefix: "Panggil",
    mcp_bridge_note: "Endpoint mendukung HTTP Streamable JSON-RPC serta bridge stdio di",
    clip_kicker: "Mesin potong vertikal",
    clip_title: "Tarik hingga 30 short vertikal",
    clip_sub: "Beri skor hook dari dialog multi-take, pilih gaya caption, lalu kirim potongan terpilih ke ruang Studio live.",
    clip_url_placeholder: "Tempel URL video atau kosongkan untuk contoh multi-take",
    clip_shorts_unit: "short",
    clip_rank_btn: "Urutkan hook",
    clip_open_studio: "Buka di Studio Live",
    clip_upload_btn: "Unggah video lokal",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Periksa segel ekspor di rantai.",
    verify_sub: "Pilih file ekspor atau tempel signature Memo Devnet untuk mencocokkan hash SHA-256 revisi timeline.",
    verify_placeholder: "Tempel signature transaksi Solana Devnet",
    verify_file_btn: "Cek SHA-256 file",
    verify_btn: "Periksa signature",
    verify_checking: "Memeriksa...",
    verify_hash_label: "SHA-256 file lokal:",
    verify_hash_match: "Hash cocok dengan catatan Memo di rantai.",
    verify_hash_mismatch: "Hash tidak cocok dengan catatan Memo di rantai.",
    footer_note: "Takebay merender langsung di browser dengan sinkronisasi Cloudflare Durable Objects dan segel Memo Solana Devnet.",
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
    nav_home: "Inicio",
    hero_kicker: "Streamable HTTP MCP · Estudio multi-agente en vivo",
    hero_title: "Dirige el corte. Mira a los agentes editar en vivo.",
    hero_sub:
      "Conecta Antigravity, Claude Code, Cursor o Codex a una linea de tiempo estilo CapCut. Haz rough cuts, genera hasta 30 shorts verticales y exporta a Premiere, Resolve, Avid o CapCut.",
    hero_cta_studio: "Abrir Estudio",
    hero_cta_clipper: "Abrir Clipper",
    hero_copy_cmd: "Copiar URL MCP",
    hero_copied: "Copiado",
    hero_caption: "Vista previa real sobre el mismo motor de timeline. Cinco cursores se mueven en cada cambio.",
    mini_active_cursors: "cursores activos",
    mini_pause: "Pausa",
    mini_play: "Play",
    mini_crew_log: "Registro",
    mini_captioner_live: "Captioner · vivo",
    walk_eyebrow: "Demostracion",
    walk_title: "Grabado desde el editor real.",
    walk_sub: "Recorrido 1080p por el estudio, cortes multi-agente, Clipper y llamadas MCP en vivo.",
    wb_eyebrow: "Panel",
    wb_title: "Todas las herramientas en una pestana.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Editar hablando",
    wb_tab_audio: "Subtitulos y Musica",
    wb_tab_mcp: "36 Herramientas",
    wb_tab_export: "Exportar NLE",
    wb_rough_title: "Registro de tomas y montaje automatico",
    wb_rough_desc: "Logger indexa palabras y camaras, Director elige la mejor toma, Editor elimina pausas y Captioner sincroniza subtitulos.",
    wb_rough_cta: "Abrir sala rough cut",
    wb_clip_title: "Hasta 30 shorts verticales de una grabacion",
    wb_clip_desc: "Puntua ganchos de entrevistas o directos y abre cada short en una pestana 9:16 lista para editar.",
    wb_clip_cta: "Abrir AI Clipper",
    wb_talk_title: "Haz clic en palabras para cortar",
    wb_talk_desc: "Cada cambio actualiza la linea de tiempo compartida. Haz clic para quitar muletillas o escribe ordenes en Estudio.",
    wb_talk_hint: "Haz clic para cortar",
    wb_mcp_placeholder: "Filtrar 36 herramientas MCP",
    wb_exp_format: "Formato",
    wb_exp_opens: "Abre en",
    wb_exp_carries: "Conserva",
    mcp_eyebrow: "MCP Universal",
    mcp_title: "Un punto HTTP para cada agente.",
    mcp_sub: "Crea una sala para recibir tu URL Streamable HTTP MCP sin instalar Python.",
    mcp_new_room: "Crear sala",
    mcp_creating: "Creando...",
    mcp_open_playground: "Abrir MCP Playground",
    mcp_open_room: "Abrir sala",
    mcp_config_label: "JSON Antigravity / Cursor / Claude",
    mcp_hub_kicker: "Streamable HTTP MCP 2025-03-26",
    mcp_hub_title: "MCP Playground Universal",
    mcp_hub_sub: "Crea una sala y ejecuta llamadas JSON-RPC en vivo contra la linea de tiempo.",
    mcp_provision_btn: "Crear sala",
    mcp_new_room_btn: "Nueva sala",
    mcp_client_config: "Configuracion del cliente",
    mcp_copy: "Copiar",
    mcp_live_call: "Llamada en vivo",
    mcp_sending: "Enviando...",
    mcp_call_prefix: "Llamar",
    mcp_bridge_note: "Compatible con HTTP Streamable JSON-RPC y el puente stdio en",
    clip_kicker: "Motor vertical",
    clip_title: "Saca hasta 30 shorts verticales",
    clip_sub: "Puntua ganchos de dialogo y envia tus cortes al Estudio en vivo.",
    clip_url_placeholder: "Pega URL de video o deja vacio para muestra",
    clip_shorts_unit: "shorts",
    clip_rank_btn: "Ordenar",
    clip_open_studio: "Abrir en Estudio",
    clip_upload_btn: "Subir video local",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Verifica un sello en cadena.",
    verify_sub: "Pega una firma Memo de Devnet o selecciona un archivo local para validar su SHA-256.",
    verify_placeholder: "Pega firma de transaccion Solana Devnet",
    verify_file_btn: "SHA-256 archivo",
    verify_btn: "Verificar firma",
    verify_checking: "Verificando...",
    verify_hash_label: "SHA-256 local:",
    verify_hash_match: "El hash coincide con el registro Memo.",
    verify_hash_mismatch: "El hash no coincide con el registro Memo.",
    footer_note: "Takebay renderiza en el navegador con sincronizacion en Cloudflare Durable Objects y sellos Memo en Solana Devnet.",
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
    nav_home: "ホーム",
    hero_kicker: "Streamable HTTP MCP · リアルタイム編集スタジオ",
    hero_title: "編集を指示し、エージェントのカットを見る。",
    hero_sub:
      "Antigravity、Claude Code、Cursor、CodexをCapCut風タイムラインに直接接続。ラフカット、最大30本のショート生成、Premiere/Resolve/CapCut書き出しに対応。",
    hero_cta_studio: "スタジオを開く",
    hero_cta_clipper: "AIクリッパー",
    hero_copy_cmd: "MCP URLコピー",
    hero_copied: "コピー済",
    hero_caption: "共有タイムラインエンジン上で5つのエージェントカーソルが動作。",
    mini_active_cursors: "アクティブ",
    mini_pause: "一時停止",
    mini_play: "再生",
    mini_crew_log: "ログ",
    mini_captioner_live: "Captioner · 稼働中",
    walk_eyebrow: "ウォークスルー",
    walk_title: "実稼働エディタの収録映像。",
    walk_sub: "1080pでのライブスタジオ、複数エージェント編集、クリッパー、MCP呼び出し。",
    wb_eyebrow: "ワークベンチ",
    wb_title: "すべての編集機能を1タブに。",
    wb_tab_rough: "ラフカット",
    wb_tab_clipper: "AIクリッパー",
    wb_tab_talk: "チャット編集",
    wb_tab_audio: "字幕と音楽",
    wb_tab_mcp: "36 MCPツール",
    wb_tab_export: "NLE書き出し",
    wb_rough_title: "テイク記録と自動組み立て",
    wb_rough_desc: "Loggerが発話とカメラを解析し、Directorがベストテイクを選択、Editorが無音をカット、Captionerが字幕を同期します。",
    wb_rough_cta: "ラフカットを開く",
    wb_clip_title: "1本の動画から最大30本の縦型ショート",
    wb_clip_desc: "フックをスコア化して9:16シーケンスタブへ直接変換します。",
    wb_clip_cta: "AIクリッパーを開く",
    wb_talk_title: "単語クリックでカット",
    wb_talk_desc: "不要なフィラーをクリックで削除し、タイムラインへ即時反映します。",
    wb_talk_hint: "単語をクリックしてカット",
    wb_mcp_placeholder: "36個のMCPツールを検索",
    wb_exp_format: "形式",
    wb_exp_opens: "対応ソフト",
    wb_exp_carries: "引き継ぐ内容",
    mcp_eyebrow: "ユニバーサルMCP",
    mcp_title: "全エージェント共通のHTTPエンドポイント。",
    mcp_sub: "ルームを作成して専用のStreamable HTTP MCP URLを取得。",
    mcp_new_room: "ルーム作成",
    mcp_creating: "作成中...",
    mcp_open_playground: "MCP Playground",
    mcp_open_room: "ルームを開く",
    mcp_config_label: "Antigravity / Cursor / Claude JSON",
    mcp_hub_kicker: "Streamable HTTP MCP 2025-03-26",
    mcp_hub_title: "ユニバーサルMCP Playground",
    mcp_hub_sub: "ルームを作成してJSON-RPCツール呼び出しをライブテストします。",
    mcp_provision_btn: "ルーム作成",
    mcp_new_room_btn: "新規ルーム",
    mcp_client_config: "クライアント設定",
    mcp_copy: "コピー",
    mcp_live_call: "ライブ実行",
    mcp_sending: "送信中...",
    mcp_call_prefix: "実行",
    mcp_bridge_note: "HTTP Streamableおよびstdioブリッジに対応:",
    clip_kicker: "縦型ショート生成",
    clip_title: "最大30本の縦型ショートを作成",
    clip_sub: "対話のフックを評価し、選択したカットをライブスタジオへ送信します。",
    clip_url_placeholder: "動画URLを入力（空欄でサンプル使用）",
    clip_shorts_unit: "本",
    clip_rank_btn: "フック評価",
    clip_open_studio: "スタジオで開く",
    clip_upload_btn: "ローカル動画を選択",
    verify_eyebrow: "Solana Devnet",
    verify_title: "エクスポート署名を検証。",
    verify_sub: "Devnet Memo署名またはローカルファイルのSHA-256を照合します。",
    verify_placeholder: "Solana Devnetトランザクション署名を入力",
    verify_file_btn: "ファイルSHA-256",
    verify_btn: "検証する",
    verify_checking: "確認中...",
    verify_hash_label: "ローカルSHA-256:",
    verify_hash_match: "オンチェーン記録と一致しました。",
    verify_hash_mismatch: "オンチェーン記録と一致しません。",
    footer_note: "ブラウザ描画、Cloudflare Durable Objects同期、Solana Devnet Memo記録に対応。",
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
    nav_home: "Start",
    hero_kicker: "Streamable HTTP MCP · Echtzeit-Mehragenten-Studio",
    hero_title: "Schnitt vorgeben. Agenten live schneiden sehen.",
    hero_sub:
      "Verbinde Antigravity, Claude Code, Cursor oder Codex direkt mit einer CapCut-ahnlichen Browser-Timeline. Rough Cuts, bis zu 30 vertikale Shorts und Export zu Premiere, Resolve, Avid oder CapCut.",
    hero_cta_studio: "Studio offnen",
    hero_cta_clipper: "AI Clipper",
    hero_copy_cmd: "MCP URL kopieren",
    hero_copied: "Kopiert",
    hero_caption: "Echte Vorschau auf derselben Timeline-Engine. Funf Cursor bewegen sich bei jedem Schritt.",
    mini_active_cursors: "aktive Cursor",
    mini_pause: "Pause",
    mini_play: "Play",
    mini_crew_log: "Crew Log",
    mini_captioner_live: "Captioner · live",
    walk_eyebrow: "Video-Tour",
    walk_title: "Aus dem laufenden Editor aufgenommen.",
    walk_sub: "1080p-Durchlauf durch Live-Studio, Mehragenten-Schnitte, Clipper und MCP-Aufrufe.",
    wb_eyebrow: "Werkbank",
    wb_title: "Alle Schnittwerkzeuge in einem Tab.",
    wb_tab_rough: "Rough Cut",
    wb_tab_clipper: "AI Clipper",
    wb_tab_talk: "Per Text schneiden",
    wb_tab_audio: "Untertitel & Musik",
    wb_tab_mcp: "36 MCP-Tools",
    wb_tab_export: "NLE-Export",
    wb_rough_title: "Automatisches Take-Logging und Rohschnitt",
    wb_rough_desc: "Logger indexiert Takes, Director wahlt die starkste Aufnahme, Editor schneidet Pausen und Captioner synchronisiert Untertitel.",
    wb_rough_cta: "Rohschnitt offnen",
    wb_clip_title: "Bis zu 30 vertikale Shorts pro Aufnahme",
    wb_clip_desc: "Bewerte Hooks aus langen Aufnahmen und offne sie direkt als 9:16-Sequenz.",
    wb_clip_cta: "AI Clipper offnen",
    wb_talk_title: "Worter anklicken zum Schneiden",
    wb_talk_desc: "Klicke Fullworter an, um sie aus dem Transkript zu entfernen, oder steuere das Studio per Textbefehl.",
    wb_talk_hint: "Wort anklicken zum Schneiden",
    wb_mcp_placeholder: "36 MCP-Tools filtern",
    wb_exp_format: "Format",
    wb_exp_opens: "Offnet in",
    wb_exp_carries: "Inhalt",
    mcp_eyebrow: "Universelles MCP",
    mcp_title: "Ein HTTP-Endpunkt fur jeden Agenten.",
    mcp_sub: "Raum erstellen und eine eigene Streamable HTTP MCP-URL erhalten.",
    mcp_new_room: "Raum erstellen",
    mcp_creating: "Erstellt...",
    mcp_open_playground: "MCP Playground",
    mcp_open_room: "Raum offnen",
    mcp_config_label: "Antigravity / Cursor / Claude JSON",
    mcp_hub_kicker: "Streamable HTTP MCP 2025-03-26",
    mcp_hub_title: "Universeller MCP Playground",
    mcp_hub_sub: "Erstelle einen Raum und teste JSON-RPC-Aufrufe live auf der Timeline.",
    mcp_provision_btn: "Raum erstellen",
    mcp_new_room_btn: "Neuer Raum",
    mcp_client_config: "Client-Konfiguration",
    mcp_copy: "Kopieren",
    mcp_live_call: "Live-Aufruf",
    mcp_sending: "Sendet...",
    mcp_call_prefix: "Starte",
    mcp_bridge_note: "Unterstutzt HTTP Streamable JSON-RPC und die Stdio-Bridge unter",
    clip_kicker: "Vertikal-Engine",
    clip_title: "Bis zu 30 vertikale Shorts ziehen",
    clip_sub: "Bewerte Dialog-Hooks und sende ausgewahlte Clips in einen Live-Studio-Raum.",
    clip_url_placeholder: "Video-URL einfugen oder leer lassen",
    clip_shorts_unit: "Shorts",
    clip_rank_btn: "Hooks bewerten",
    clip_open_studio: "Im Studio offnen",
    clip_upload_btn: "Lokales Video laden",
    verify_eyebrow: "Solana Devnet",
    verify_title: "Export-Siegel on-chain prufen.",
    verify_sub: "Devnet-Memo-Signatur einfugen oder lokale Datei per SHA-256 abgleichen.",
    verify_placeholder: "Solana Devnet Signatur einfugen",
    verify_file_btn: "Datei SHA-256",
    verify_btn: "Signatur prufen",
    verify_checking: "Pruft...",
    verify_hash_label: "Lokaler SHA-256:",
    verify_hash_match: "Hash stimmt mit dem Memo-Eintrag uberein.",
    verify_hash_mismatch: "Hash stimmt nicht mit dem Memo-Eintrag uberein.",
    footer_note: "Browser-Rendering mit Cloudflare-Durable-Objects-Sync und Solana-Devnet-Memo.",
    studio_live: "Live-Sync",
    studio_local: "Lokal",
    studio_export: "Export",
    studio_mcp: "MCP",
    studio_seal: "Siegel",
  },
};
