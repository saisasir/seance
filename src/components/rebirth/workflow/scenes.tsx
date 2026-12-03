import type { OwnDependenciesReport } from "@/lib/ownDependencies";
import { archaeologyRows, conditionEvidence, rulesReading, stageOneFacts } from "@/lib/rebirth/realFacts";
import { MAP_REJECTED_LABEL, MAP_SUPPORTED_LABEL } from "@/lib/rebirthCopy";
import type { VitalSigns } from "@/lib/schemas";
import { delay, Dot, Drawing, flyFrom, hexPoints, T, tombPath, type SceneProps } from "./kit";

// The picture for each stage. With no repository loaded, every node is an example kind of thing to look for. Once a
// repository is loaded, stages 1 to 3 show what Séance itself measured or read, and say plainly what it did not read.
// Stages 4 to 8 are the external AI's work, so they stay a plan. Nothing here is a finding of the AI.

const march = (calm: boolean) => (calm ? "" : " rb-march");
const short = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** What a stage 1 to 3 scene needs to show a real repository. Both are null until one is loaded. */
export type RealProps = { vitals: VitalSigns | null; dependencies?: OwnDependenciesReport | null };

export function SceneSelected({ calm, vitals }: SceneProps & RealProps) {
  const slab = "M20 236V96Q20 36 80 36H130Q190 36 190 96V236Z";
  const chips = stageOneFacts(vitals);
  const name = vitals === null ? "Your repository" : short(`${vitals.owner}/${vitals.repo}`, 18);
  return (
    <Drawing
      label={
        vitals === null
          ? "Example: one repository is scanned, and six kinds of verified facts from GitHub flow out of it. Languages, file tree, README and dependencies are left for the AI."
          : `${vitals.owner}/${vitals.repo}: six facts Séance verified from GitHub, with the languages, file tree and source code left for the AI.`
      }
      defs={
        <clipPath id="rb-slab">
          <path d={slab} />
        </clipPath>
      }
    >
      <g className="rb-a">
        <path d={slab} className="rb-fc rb-st" strokeWidth={3} />
        <path d="M20 92H190" className="rb-fn rb-st" strokeWidth={2} />
        {!calm && (
          <g clipPath="url(#rb-slab)">
            <rect x={14} y={36} width={18} height={200} className="rb-ft rb-beam" />
          </g>
        )}
        <T x={105} y={72} cls="rb-b rb-m rb-c">
          {name}
        </T>
        <T x={105} y={150} cls="rb-ts rb-c">
          {vitals === null ? "one public" : "this repository,"}
        </T>
        <T x={105} y={168} cls="rb-ts rb-c">
          {vitals === null ? "GitHub repository" : "read from GitHub"}
        </T>
      </g>
      <path className="rb-ln rb-st" pathLength={1} d="M190 135H244" />
      <Dot path="M190 135H244" dur={1.4} begin={1.2} cls="rb-ft" calm={calm} />
      <g className="rb-a" style={delay(0.3)}>
        <rect x={244} y={34} width={376} height={206} rx={8} className={`rb-fn rb-st${march(calm)}`} strokeWidth={2} strokeDasharray="6 5" />
        <T x={432} y={26} cls="rb-m rb-ts rb-c">
          VERIFIED BY SÉANCE, FROM GITHUB
        </T>
      </g>
      {chips.map((chip, i) => {
        const x = 254 + (i % 2) * 186;
        const y = 46 + Math.floor(i / 2) * 64;
        return (
          <g key={chip.label} className="rb-a" style={delay(0.5 + i * 0.14)}>
            <rect x={x} y={y} width={172} height={52} rx={6} className="rb-fc rb-st" strokeWidth={2} />
            {chip.value === null ? (
              <>
                <T x={x + 12} y={y + 22} cls="rb-b">{chip.label}</T>
                <T x={x + 12} y={y + 40} cls="rb-ts">{chip.sub}</T>
              </>
            ) : (
              <>
                <T x={x + 12} y={y + 19} cls="rb-ts">
                  {chip.label}
                  {chip.sub === "current count" ? " (current count)" : ""}
                </T>
                <T x={x + 12} y={y + 40} cls="rb-b rb-m">{short(chip.value, 16)}</T>
              </>
            )}
          </g>
        );
      })}
      <g className="rb-a" style={delay(1.5)}>
        <rect x={250} y={248} width={365} height={72} rx={6} className={`rb-fn rb-ss${march(calm)}`} strokeWidth={2} strokeDasharray="6 5" />
        <T x={262} y={270} cls="rb-m rb-ts">
          NOT VERIFIED. THE AI INSPECTS THESE:
        </T>
        <T x={262} y={292}>Languages · file tree · README text</T>
        <T x={262} y={310}>Dependencies · APIs · tests and CI</T>
      </g>
    </Drawing>
  );
}

export function SceneCondition({ calm, vitals }: SceneProps & RealProps) {
  const evidence = conditionEvidence(vitals);
  const reading = rulesReading(vitals);
  const labels = [
    ["Abandoned", "needs evidence of leaving"],
    ["Inactive", "quiet, but not shown to be left"],
    ["Finished / Stable", "a quiet project can simply be complete"],
    ["Underutilized", "good parts, few users"],
    ["Unknown", "too little evidence"],
  ] as const;
  return (
    <Drawing
      label={
        vitals === null
          ? "Example: evidence categories flow into a scale, then to five condition labels. The AI chooses one label and shows its evidence."
          : `${vitals.owner}/${vitals.repo}: six kinds of evidence with what Séance measured for each, a scale, and five condition labels. Séance's own rules say ${reading}, as a starting hypothesis. The AI chooses the label.`
      }
    >
      {evidence.map((e, i) => {
        const y = 20 + i * 52;
        const path = `M246 ${y + 21}C262 ${y + 21} 262 170 276 170`;
        return (
          <g key={e.label}>
            <g className="rb-a" style={delay(i * 0.12)}>
              <rect x={10} y={y} width={236} height={42} rx={5} className="rb-fc rb-sa" strokeWidth={2} />
              <T x={22} y={y + 18} cls="rb-b">{e.label}</T>
              {e.line !== null && <T x={22} y={y + 34} cls="rb-ts">{short(e.line, 40)}</T>}
            </g>
            <path className="rb-ln rb-sa" pathLength={1} style={{ ...delay(0.8 + i * 0.08), strokeWidth: 2, opacity: 0.5 }} d={path} />
            <Dot path={path} dur={2.6} begin={1.4 + i * 0.35} cls="rb-fa" calm={calm} />
          </g>
        );
      })}
      <g className="rb-a" style={delay(1.3)}>
        <circle cx={302} cy={170} r={27} className="rb-fc rb-sa" strokeWidth={3} />
        <T x={302} y={178} cls="rb-b rb-c">⚖</T>
        {!calm && <circle cx={302} cy={170} r={27} className="rb-fn rb-sa rb-ring" style={delay(1.6)} />}
      </g>
      {reading !== null && (
        <g className="rb-a" style={delay(1.6)}>
          <T x={302} y={214} cls="rb-ts rb-c">Séance&apos;s rules:</T>
          <T x={302} y={229} cls="rb-b rb-m rb-c">{reading}</T>
          <T x={302} y={243} cls="rb-ts rb-c">a hypothesis</T>
        </g>
      )}
      {labels.map(([name, sub], i) => {
        const y = 18 + i * 60;
        return (
          <g key={name}>
            <path className="rb-ln rb-sa" pathLength={1} style={{ ...delay(1.5 + i * 0.08), strokeWidth: 2, opacity: 0.45 }} d={`M329 170C345 170 345 ${y + 25} 360 ${y + 25}`} />
            <g className="rb-rise" style={delay(1.6 + i * 0.14)}>
              <path d={tombPath(360, y, 262, 50)} className="rb-fc rb-sa" strokeWidth={2.5} />
              <T x={374} y={y + 22} cls="rb-b rb-m">{name}</T>
              <T x={374} y={y + 39} cls="rb-ts">{sub}</T>
            </g>
          </g>
        );
      })}
      <T x={491} y={334} cls="rb-ts rb-c">The AI picks one label and shows why.</T>
    </Drawing>
  );
}

export function SceneArchaeology({ calm, vitals, dependencies }: SceneProps & RealProps) {
  const rows = archaeologyRows(vitals, dependencies);
  const loaded = vitals !== null;
  const profile = ["Original purpose", "Architecture and stack", "Core modules and interfaces"];
  return (
    <Drawing
      label={
        loaded
          ? `${vitals.owner}/${vitals.repo}: the six places an archaeologist looks, with what Séance itself read in each. It read the README, the root dependency file and the activity history, and did not read the folder tree or any source code. The AI writes a profile and lists files it could not read.`
          : "Example: a lens moves down the layers of a repository, starting from the README and manifests, then only what is relevant. The AI writes a profile and lists files it could not read."
      }
    >
      {rows.map((_, i) => (
        <rect key={i} x={14} y={14 + i * 52} width={300} height={52} className={i % 2 ? "rb-g2" : "rb-g1"} />
      ))}
      <rect x={14} y={14} width={300} height={312} rx={6} className="rb-fn rb-ss" strokeWidth={2} />
      {rows.map((row, i) => (
        <g key={row.name} className="rb-a" style={delay(i * 0.18)}>
          <rect
            x={28}
            y={21 + i * 52}
            width={256}
            height={38}
            rx={5}
            className="rb-fc rb-sa"
            strokeWidth={i < 2 ? 3 : 1.5}
            strokeDasharray={(loaded ? !row.read : i > 3) ? "5 4" : undefined}
          />
          <T x={40} y={38 + i * 52} cls="rb-b">{row.name}</T>
          <T x={40} y={52 + i * 52} cls="rb-ts">{short(row.reading ?? row.hint, 38)}</T>
          {!calm && <rect x={28} y={21 + i * 52} width={256} height={38} rx={5} className="rb-flash" style={delay(0.7 + i * 0.5)} />}
        </g>
      ))}
      {!calm && (
        <g className="rb-lens">
          <circle cx={296} cy={40} r={15} className="rb-fc rb-sr" strokeWidth={3} />
          <path d="M286 52L272 66" className="rb-fn rb-sr" strokeWidth={5} strokeLinecap="round" />
        </g>
      )}
      <T x={480} y={24} cls="rb-m rb-ts rb-c">THE PROFILE THE AI WRITES</T>
      {profile.map((p, i) => (
        <g key={p} className="rb-slide" style={delay(1.2 + i * 0.3)}>
          <rect x={340} y={38 + i * 58} width={280} height={46} rx={6} className="rb-fc rb-sa" strokeWidth={2} />
          <T x={354} y={66 + i * 58} cls="rb-b">{p}</T>
        </g>
      ))}
      <g className="rb-slide" style={delay(2.2)}>
        <rect x={340} y={212} width={280} height={46} rx={6} className={`rb-fn rb-sr${march(calm)}`} strokeWidth={2} strokeDasharray="6 5" />
        <T x={354} y={240} cls="rb-b">? Files it could not inspect</T>
      </g>
      <g className="rb-a" style={delay(2.5)}>
        <rect x={340} y={276} width={280} height={44} rx={6} className="rb-fp rb-ss" strokeWidth={1.5} />
        <T x={480} y={294} cls="rb-ts rb-c">Never runs the code. Never installs anything.</T>
        <T x={480} y={310} cls="rb-ts rb-c">Reads, and says what it could not read.</T>
      </g>
    </Drawing>
  );
}

export function SceneAssets({ calm }: SceneProps) {
  const kinds = [
    ["Source", "code"],
    ["Algorithm", ""],
    ["Architecture", ""],
    ["Interface", "or API"],
    ["Data", "model"],
    ["Design", "pattern"],
    ["Workflow", "or idea"],
  ] as const;
  return (
    <Drawing label="Example: seven kinds of reusable asset rise out of the ground, each needing a file path and symbol. One dashed kind shows an unverified asset that is kept out of matching.">
      <path d="M0 304Q80 292 160 304T320 304T480 304T640 304V340H0Z" className="rb-g1" />
      <path d="M0 318Q100 308 200 318T400 318T640 318V340H0Z" className="rb-g2" />
      {kinds.map(([a, b], i) => {
        const x = 82 + (i % 4) * 158;
        const y = i < 4 ? 88 : 226;
        const d = 0.15 + i * 0.22;
        return (
          <g key={a}>
            {!calm && <circle cx={x} cy={y} r={50} className="rb-sa rb-ring" style={delay(d + 0.5)} />}
            <g className="rb-rise" style={delay(d)}>
              <polygon points={hexPoints(x, y, 50)} className="rb-fa rb-sa" strokeWidth={3} />
              {b ? (
                <>
                  <T x={x} y={y - 3} cls="rb-b rb-on-a rb-c">{a}</T>
                  <T x={x} y={y + 13} cls="rb-ts rb-on-a rb-c">{b}</T>
                </>
              ) : (
                <T x={x} y={y + 4} cls="rb-b rb-on-a rb-c">{a}</T>
              )}
            </g>
            <T x={x} y={y + 72} cls="rb-ts rb-c">needs path + symbol</T>
          </g>
        );
      })}
      <g className="rb-rise" style={delay(1.8)}>
        <polygon points={hexPoints(556, 226, 50)} className={`rb-fn rb-sr${calm ? "" : " rb-flick"}`} strokeWidth={3} strokeDasharray="6 5" />
        <T x={556} y={222} cls="rb-b rb-c">Unverified</T>
        <T x={556} y={238} cls="rb-ts rb-c">no path seen</T>
      </g>
      <T x={556} y={298} cls="rb-ts rb-c">kept out of matching</T>
      <T x={320} y={334} cls="rb-ts rb-c">Each kind is an example of what to look for, not a finding.</T>
    </Drawing>
  );
}

export function SceneResearch({ calm }: SceneProps) {
  const fields = [
    ["Problem", "a current engineering problem", "●"],
    ["Source", "a link to a reliable page", "↗"],
    ["Date", "when it was published or updated", "◷"],
  ] as const;
  return (
    <Drawing label="Example: a sourced fact card with a problem, a link and a date, beside the AI's own analysis. A claim with no source is rejected.">
      <g className="rb-a">
        <rect x={20} y={20} width={290} height={190} rx={8} className="rb-fc rb-sa" strokeWidth={3} />
        <T x={34} y={44} cls="rb-m rb-ts">FACT: NEEDS A SOURCE</T>
        {fields.map(([a, b, icon], i) => (
          <g key={a} className="rb-slide" style={delay(0.4 + i * 0.25)}>
            <rect x={34} y={56 + i * 48} width={262} height={38} rx={4} className="rb-fp rb-ss" strokeWidth={1.5} strokeDasharray="4 4" />
            <T x={44} y={72 + i * 48} cls="rb-b">{a}</T>
            <T x={44} y={87 + i * 48} cls="rb-ts">{b}</T>
            <T x={282} y={80 + i * 48} cls="rb-b rb-m rb-c">{icon}</T>
          </g>
        ))}
        <g className="rb-stamp" style={delay(1.3)}>
          <rect x={196} y={22} width={106} height={26} rx={4} className="rb-fn rb-sa" strokeWidth={3} />
          <T x={249} y={40} cls="rb-b rb-m rb-c">EXAMPLE</T>
        </g>
      </g>
      <g className="rb-a" style={delay(0.6)}>
        <rect x={340} y={20} width={280} height={190} rx={8} className="rb-fn rb-ss" strokeWidth={2.5} strokeDasharray="7 5" />
        <T x={354} y={44} cls="rb-m rb-ts">ANALYSIS: THE AI&apos;S OWN VIEW</T>
        <T x={354} y={78} cls="rb-b">Why the asset might help</T>
        <T x={354} y={100}>Labelled as analysis, never</T>
        <T x={354} y={118}>presented as a fact.</T>
        <T x={354} y={160} cls="rb-ts">Kept apart from the facts</T>
        <T x={354} y={176} cls="rb-ts">on the left.</T>
      </g>
      <g className="rb-a" style={delay(1.5)}>
        <rect x={20} y={232} width={600} height={86} rx={8} className="rb-fn rb-sr" strokeWidth={2.5} strokeDasharray="7 5" />
        <g className={calm ? "" : "rb-shake"}>
          <circle cx={58} cy={275} r={18} className="rb-fc rb-sr" strokeWidth={3} />
          <T x={58} y={281} cls="rb-b rb-m rb-c">✕</T>
        </g>
        <T x={92} y={266} cls="rb-b">A claim with no source and no date is not written down as a fact.</T>
        <T x={92} y={288} cls="rb-ts">With no reliable source the AI says the research is limited.</T>
      </g>
    </Drawing>
  );
}

export function SceneMatching({ calm }: SceneProps) {
  const assets = ["Source code", "Algorithm", "Design pattern"];
  const problems = ["A current problem", "A dated source", "An open challenge"];
  return (
    <Drawing label="Example: asset kinds on the left, modern problem kinds on the right. Two supported connections, and one rejected for lacking a technical link.">
      {assets.map((a, i) => (
        <g key={a} className="rb-a" style={delay(i * 0.2)}>
          <rect x={20} y={46 + i * 90} width={190} height={56} rx={28} className="rb-fa rb-sa" strokeWidth={2} />
          <T x={115} y={78 + i * 90} cls="rb-b rb-on-a rb-c">{a}</T>
          <T x={115} y={92 + i * 90} cls="rb-ts rb-on-a rb-c">example kind</T>
        </g>
      ))}
      {problems.map((p, i) => (
        <g key={p} className="rb-a" style={delay(0.5 + i * 0.2)}>
          <rect x={430} y={46 + i * 90} width={190} height={56} rx={10} className="rb-fc rb-sa" strokeWidth={2} />
          <T x={525} y={78 + i * 90} cls="rb-b rb-c">{p}</T>
          <T x={525} y={92 + i * 90} cls="rb-ts rb-c">example kind</T>
        </g>
      ))}
      <path className="rb-ln rb-sa" pathLength={1} style={delay(1.2)} d="M210 74H430" />
      <path className="rb-ln rb-sa" pathLength={1} style={delay(1.5)} d="M210 164H430" />
      <Dot path="M210 74H430" dur={2.2} begin={2.3} cls="rb-fr" calm={calm} />
      <Dot path="M210 164H430" dur={2.2} begin={2.9} cls="rb-fr" calm={calm} />
      <path d="M210 254H290M350 254H430" className="rb-fn rb-sr" strokeWidth={3} strokeDasharray="6 7" />
      <g className="rb-a" style={delay(1.9)}>
        <g className={calm ? "" : "rb-shake"}>
          <circle cx={320} cy={254} r={16} className="rb-fc rb-sr" strokeWidth={3} />
          <T x={320} y={260} cls="rb-b rb-m rb-c">✕</T>
        </g>
        <path d="M300 232L296 224M320 228V219M340 232L344 224" className="rb-fn rb-sr" strokeWidth={2.5} strokeLinecap="round" />
      </g>
      <T x={320} y={66} cls="rb-ts rb-c">{MAP_SUPPORTED_LABEL.toLowerCase()}</T>
      <T x={320} y={150} cls="rb-ts rb-c">{MAP_SUPPORTED_LABEL.toLowerCase()}</T>
      <T x={320} y={290} cls="rb-ts rb-c">{MAP_REJECTED_LABEL.toLowerCase()}</T>
      <T x={320} y={330} cls="rb-ts rb-c">Up to five opportunities. If nothing fits, the AI says so.</T>
    </Drawing>
  );
}

export function SceneBlueprint({ calm }: SceneProps) {
  const existing = ["Reusable assets with file paths", "License status and limits", "Known technical constraints"];
  const fresh = [
    ["Architecture", ""],
    ["Technology", "stack"],
    ["MVP", "scope"],
    ["Milestones", ""],
    ["Risks", "and open questions"],
  ] as const;
  return (
    <Drawing
      label="Example: blueprint blocks snap together from two groups, existing repository facts and new design decisions, which stay visibly separate."
      defs={
        <>
          <linearGradient id="rb-sh" x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".45" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="rb-right">
            <rect x={340} y={38} width={280} height={260} />
          </clipPath>
        </>
      }
    >
      <T x={160} y={22} cls="rb-m rb-ts rb-c">EXISTING REPOSITORY FACTS</T>
      <T x={480} y={22} cls="rb-m rb-ts rb-c">NEW DESIGN DECISIONS</T>
      {existing.map((b, i) => (
        <g key={b} className="rb-fly" style={flyFrom(i * 0.25, -110, 0)}>
          <rect x={20} y={38 + i * 92} width={280} height={76} rx={8} className="rb-fd rb-ss" strokeWidth={2} />
          <T x={34} y={70 + i * 92} cls="rb-b">{b}</T>
          <T x={34} y={90 + i * 92} cls="rb-m rb-ts">FROM THE REPOSITORY</T>
        </g>
      ))}
      {fresh.map(([a, b], i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const w = i === 4 ? 280 : 136;
        const cx = 340 + col * 144 + w / 2;
        return (
          <g key={a} className="rb-fly" style={flyFrom(0.4 + i * 0.25, i % 2 ? 120 : -60, i === 4 ? 60 : -40)}>
            <rect x={340 + col * 144} y={38 + row * 92} width={w} height={76} rx={8} className="rb-fa rb-sa" strokeWidth={2} />
            <T x={cx} y={b ? 66 + row * 92 : 76 + row * 92} cls="rb-b rb-on-a rb-c">{a}</T>
            {b && (
              <T x={cx} y={84 + row * 92} cls="rb-ts rb-on-a rb-c">{b}</T>
            )}
            <T x={cx} y={102 + row * 92} cls="rb-m rb-ts rb-on-a rb-c">NEW DESIGN</T>
          </g>
        );
      })}
      <path d="M320 30V318" className="rb-fn rb-sr" strokeWidth={2} strokeDasharray="5 6" />
      {!calm && (
        <g clipPath="url(#rb-right)">
          <rect x={330} y={30} width={60} height={290} fill="url(#rb-sh)" className="rb-shim" />
        </g>
      )}
      <T x={320} y={334} cls="rb-ts rb-c">Old facts and new designs are marked apart.</T>
    </Drawing>
  );
}
