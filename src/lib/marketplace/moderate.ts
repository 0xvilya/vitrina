export type ModerationStatus = "approved" | "quarantined" | "rejected";

export type ModerationResult = {
  status: ModerationStatus;
  reason: string;
};

const HARD: RegExp[] = [
  /продам\s+аккаунт/iu,
  /куплю\s+аккаунт/iu,
  /аккаунты\s+в\s+наличии/iu,
  /логин\s*[:/]\s*парол/iu,
  /слив\s+баз/iu,
  /база\s+клиентов/iu,
  /украден/iu,
  /кардинг/iu,
  /поддельн\w+\s+(паспорт|документ)/iu,
  /вредонос/iu,
  /стилер/iu,
  /кейлоггер/iu,
  /заказать\s+ddos/iu,
  /наркотик/iu,
  /закладк/iu,
  /огнестрел/iu,
  /взлом\s+аккаунт/iu,
  /крякнут/iu,
  /пиратск\w+\s+копи/iu,
  /stolen\s+account/iu,
  /stolen\s+database/iu,
  /malware/iu,
  /keylogger/iu,
  /fake\s+passport/iu,
  /carding/iu,
  /fullz/iu,
  /ddos\s+for\s+hire/iu,
  /cracked\s+software/iu,
  /nulled\s+script/iu,
  /buy\s+cc\b/iu,
];

/** Ambiguous alone — one hit must not block an honest listing. */
const SOFT: RegExp[] = [
  /аккаунт/iu,
  /(?<![\p{L}\p{N}])баз[аые](?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])ключ(?![\p{L}\p{N}])/iu,
  /взлом/iu,
  /(?<![\p{L}\p{N}])crack(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])dump(?![\p{L}\p{N}])/iu,
  /парол/iu,
  /(?<![\p{L}\p{N}])логи(?![\p{L}\p{N}])/iu,
];

export function moderateText(parts: string[]): ModerationResult {
  const text = parts.join("\n");
  const hard = HARD.filter((re) => re.test(text)).length;
  if (hard > 0) {
    return {
      status: "rejected",
      reason:
        "Похоже на запрещённый товар или услугу (аккаунты, вредоносный код, поддельные документы, нелегальные предложения). Сформулируйте легальное предложение или подайте апелляцию.",
    };
  }
  const soft = SOFT.filter((re) => re.test(text)).length;
  if (soft >= 2) {
    return {
      status: "quarantined",
      reason:
        "Несколько неоднозначных формулировок. Объявление отправлено на ручную проверку, а не отклонено автоматически.",
    };
  }
  return { status: "approved", reason: "" };
}

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const FILE_EXT = new Set([
  ...IMAGE_EXT,
  "pdf",
  "zip",
  "txt",
  "mp3",
  "wav",
  "mp4",
  "docx",
  "svg",
  "obj",
  "fbx",
  "blend",
]);
const BLOCKED_EXT = new Set([
  "exe",
  "bat",
  "cmd",
  "scr",
  "msi",
  "js",
  "mjs",
  "dll",
  "apk",
  "html",
  "htm",
  "svgz",
]);

export type FileCheck = {
  status: ModerationStatus;
  reason: string;
  magicOk: boolean;
};

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function looksLike(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  return sig.every((b, i) => bytes[i] === b);
}

export function sniffMagic(bytes: Uint8Array): string | null {
  if (looksLike(bytes, [0x89, 0x50, 0x4e, 0x47])) return "png";
  if (looksLike(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (looksLike(bytes, [0x47, 0x49, 0x46])) return "gif";
  if (looksLike(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  if (looksLike(bytes, [0x50, 0x4b, 0x03, 0x04])) return "zip";
  if (looksLike(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes.length > 11) return "webp";
  if (looksLike(bytes, [0x49, 0x44, 0x33])) return "mp3";
  if (looksLike(bytes, [0x4d, 0x5a])) return "exe";
  if (looksLike(bytes, [0x7f, 0x45, 0x4c, 0x46])) return "elf";
  return null;
}

/**
 * File screening without a claim of catching every threat.
 * Archives and unknown binaries stay in quarantine. ClamAV is applied later if configured.
 */
export function screenFile(input: {
  filename: string;
  mime: string;
  bytes: Uint8Array;
  maxBytes: number;
  purpose: "image" | "deliverable";
  antivirus: boolean;
}): FileCheck {
  const ext = extOf(input.filename);
  if (!ext || BLOCKED_EXT.has(ext)) {
    return { status: "rejected", reason: "Этот тип файла публиковать нельзя.", magicOk: false };
  }
  const allow = input.purpose === "image" ? IMAGE_EXT : FILE_EXT;
  if (!allow.has(ext)) {
    return { status: "rejected", reason: "Расширение не входит в разрешённый список.", magicOk: false };
  }
  if (input.bytes.length === 0 || input.bytes.length > input.maxBytes) {
    return { status: "rejected", reason: "Пустой файл или превышен размер.", magicOk: false };
  }
  const magic = sniffMagic(input.bytes);
  if (magic === "exe" || magic === "elf") {
    return { status: "rejected", reason: "Содержимое похоже на исполняемый файл.", magicOk: false };
  }
  const magicOk =
    (ext === "png" && magic === "png") ||
    ((ext === "jpg" || ext === "jpeg") && magic === "jpg") ||
    (ext === "gif" && magic === "gif") ||
    (ext === "pdf" && magic === "pdf") ||
    (ext === "zip" && magic === "zip") ||
    (ext === "webp" && magic === "webp") ||
    (ext === "mp3" && (magic === "mp3" || input.bytes[0] === 0xff));
  if (["png", "jpg", "jpeg", "gif", "pdf", "zip", "webp", "mp3"].includes(ext) && !magicOk) {
    return {
      status: "rejected",
      reason: "Содержимое не совпадает с расширением.",
      magicOk: false,
    };
  }
  if (!input.mime || input.mime.length > 120) {
    return { status: "quarantined", reason: "Некорректный MIME-тип. Файл в карантине.", magicOk };
  }
  if (ext === "zip" || input.purpose === "deliverable") {
    if (!input.antivirus) {
      return {
        status: "quarantined",
        reason:
          "Файл в карантине: антивирус ClamAV не подключён, архивы и выдаваемые файлы не публикуются автоматически. Проверка не гарантирует обнаружение всех угроз.",
        magicOk,
      };
    }
    return {
      status: "quarantined",
      reason: "Файл ожидает результат антивируса и ручное подтверждение перед выдачей.",
      magicOk,
    };
  }
  if (input.purpose === "image" && magicOk) {
    return { status: "approved", reason: "", magicOk: true };
  }
  return {
    status: "quarantined",
    reason: "Формат не подтверждён однозначно. Нужна ручная проверка.",
    magicOk,
  };
}
