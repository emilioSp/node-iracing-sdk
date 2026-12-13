// Decode session YAML and provide helpers for simulator and telemetry reads.
import * as yaml from 'js-yaml';

type SectionOptions = {
  session: Buffer;
  key: string;
};

const extractYamlSection = ({
  session,
  key,
}: SectionOptions): Buffer | null => {
  const marker = session.indexOf(`\n${key}:\n`);
  if (marker === -1) return null;

  const start = marker + 1;
  const end = session.indexOf('\n\n', start);
  return session.subarray(start, end === -1 ? session.length : end);
};

export const decodeYamlSection = ({
  session,
  key,
}: SectionOptions): string | null => {
  const section = extractYamlSection({ session, key });
  if (!section) return null;

  // The encoding declaration is ASCII even when the remaining text is UTF-8.
  const weekend = extractYamlSection({ session, key: 'WeekendInfo' });
  if (
    weekend &&
    /^[ \t]+Encoding:[ \t]+UTF8[ \t]*$/m.test(weekend.toString('latin1'))
  ) {
    return section.toString('utf8');
  }

  // Older dumps omit Encoding. Keep the legacy cleanup away from UTF-8 bytes.
  return section.toString('latin1').replace(/[\x81\x8d\x8f\x90\x9d]/g, ' ');
};

// biome-ignore lint/suspicious/noExplicitAny: YAML data is dynamically typed
export const parseIRSDKYaml = (yamlStr: string): any => {
  let cleanStr = yamlStr.replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, '');

  cleanStr = cleanStr.replace(
    /((?:DriverSetupName|UserName|TeamName|AbbrevName|Initials): )(.*)/g,
    (_match, prefix, value) => {
      const escaped = value.replace(/["\\\n]/g, (c: string) => `\\${c}`);
      return `${prefix}"${escaped}"`;
    },
  );

  cleanStr = cleanStr.replace(/(\w+: )(,.*)/g, '$1"$2"');

  try {
    // biome-ignore lint/suspicious/noExplicitAny: YAML data is dynamically typed
    return yaml.load(cleanStr) as any;
  } catch (error) {
    console.error('Failed to parse YAML:', error);
    return null;
  }
};

export const checkSimStatus = async (): Promise<boolean> => {
  try {
    const response = await fetch(
      'http://127.0.0.1:32034/get_sim_status?object=simStatus',
      { signal: AbortSignal.timeout(5000) },
    );

    if (!response.ok) {
      return false;
    }

    const data = await response.text();
    return data.includes('running:1');
  } catch {
    return false;
  }
};

export const getTypeSize = (typeChar: string): number => {
  switch (typeChar) {
    case 'i':
    case 'I':
    case 'f':
      return 4;
    case 'd':
      return 8;
    case '?':
    case 'c':
      return 1;
    default:
      console.warn(`Unsupported type '${typeChar}'`);
      return 0;
  }
};
