// ── XRAY XB2 eccentric bushing geometry calculator ────────────────────────────
// Source: XRAY XB2C 2019 manual, page 12.
//
// Model verified against all 9 rows of the anti-squat table and all 9 rows of the
// toe-in table, plus the three examples shown in the manual (RF=0→0.5→1 with RR=0).
//
// Baselines (both bushings centered): AS=2°, RC=0mm, TW=0mm, Toe=4°
//
// Each bushing direction contributes a signed effect scaled by magnitude:
//   Middle (0.5) = scale 0.5; Outer (1) = scale 1.0
//
// Inner (RF) bushing affects all four values.
// Outer (RR) bushing affects AS and Toe only (same AS sign, OPPOSITE toe sign).
// RC and TW only depend on the inner bushing.
//
// Signs are [antiSquat, rollCenter, trackWidth, toeFromInner]:
const BUSHING_BASELINES = { antiSquat: 2, rollCenter: 0, trackWidth: 0, toeIn: 4 }
const POS_SIGNS = {
  // Primary axes
  RW: [ 1,    1,    1,    1  ],  // Rearward — increases AS, RC↑, TW wider, toe+
  FW: [-1,   -1,   -1,   -1  ],  // Forward  — decreases all
  OT: [ 0,    1,    1,    0  ],  // Outboard — lateral only (RC and TW)
  IN: [ 0,   -1,   -1,    0  ],  // Inboard  — lateral, opposite sign
  // 45° diagonals — split effect between the two axes
  RO: [ 0.5,  0.5,  0.5,  0.5],
  RI: [ 0.5, -0.5, -0.5,  0.5],
  FO: [-0.5,  0.5,  0.5, -0.5],
  FI: [-0.5, -0.5, -0.5, -0.5],
  CT: [ 0,    0,    0,    0  ],
}
const OUTER_MAGS = { antiSquat: 1, rollCenter: 0.75, trackWidth: 1.5, toeIn: 1 }

export function calcXrayBushingGeometry(innerVal, outerVal) {
  const parse = (val) => {
    if (!val || val === 'CT') return { pos: 'CT', scale: 0 }
    const m = val.match(/^(0\.5|1)\s+([A-Z]+)$/)
    if (!m) return { pos: 'CT', scale: 0 }
    return { pos: m[2], scale: m[1] === '0.5' ? 0.5 : 1.0 }
  }
  const inner = parse(innerVal)
  const outer = parse(outerVal)
  const iS = POS_SIGNS[inner.pos] ?? [0, 0, 0, 0]
  const oS = POS_SIGNS[outer.pos] ?? [0, 0, 0, 0]

  return {
    antiSquat:  +(BUSHING_BASELINES.antiSquat  + inner.scale * iS[0] * OUTER_MAGS.antiSquat  + outer.scale * oS[0] * OUTER_MAGS.antiSquat).toFixed(2),
    rollCenter: +(BUSHING_BASELINES.rollCenter + inner.scale * iS[1] * OUTER_MAGS.rollCenter).toFixed(3),
    trackWidth: +(BUSHING_BASELINES.trackWidth + inner.scale * iS[2] * OUTER_MAGS.trackWidth).toFixed(3),
    toeIn:      +(BUSHING_BASELINES.toeIn      + inner.scale * iS[3] * OUTER_MAGS.toeIn - outer.scale * oS[3] * OUTER_MAGS.toeIn).toFixed(2),
  }
}

// ── Platform gearbox ratios ────────────────────────────────────────────────────
// internalRatio: the fixed reduction INSIDE the car beyond spur/pinion.
// All 1/10 electric buggies here route the spur through a layshaft before
// reaching the diff, so internalRatio > 1.0.
//
// FDR (electric) = (Spur ÷ Pinion) × internalRatio
// FDR (nitro)    = (Spur ÷ ClutchBell) × internalRatio  ← mbx8 uses clutchBell field
//
// Sources:
//   xb2/xb4  : XRAY manuals (2.65 / 2.50 layshaft reduction)
//   ld3      : Schumacher Cougar LD3 manual (2.53)
//   r1b      : Community measurement / rctech thread consensus (2.65)
//   tlr22    : TLR 22 5.0 manual (2.43)
//   tlr22x4  : TLR 22X-4 manual (2.43, same layshaft ratio)
//   mbx8     : Mugen MBX8 spec sheet — 3.39 via bevel ring/pinion inside gearbox
//   sworkz   : SWorkz S350 manual (2.47)
//   b74      : Team Associated B74.2 manual (2.50)
//
// stockSpur / stockPinion: factory baseline for reference display.
export const PLATFORM_GEARBOX = {
  generic:  { internalRatio: 1.0 },
  xb2:      { internalRatio: 2.65, stockSpur: 81, stockPinion: 20 },
  xt2:      { internalRatio: 2.65, stockSpur: 81, stockPinion: 20 },
  xb4:      { internalRatio: 2.50, stockSpur: 81, stockPinion: 20 },
  ld3:      { internalRatio: 2.53, stockSpur: 80, stockPinion: 20 },
  r1b:      { internalRatio: 2.65, stockSpur: 84, stockPinion: 20 },
  tlr22:    { internalRatio: 2.43, stockSpur: 78, stockPinion: 20 },
  tlr22x4:  { internalRatio: 2.43, stockSpur: 78, stockPinion: 20 },
  mbx8:     { internalRatio: 3.39, stockSpur: 46, stockPinion: 13, nitro: true }, // spur÷clutchBell×3.39
  sworkz:   { internalRatio: 2.47, stockSpur: 87, stockPinion: 20 },
  b74:      { internalRatio: 2.50, stockSpur: 81, stockPinion: 20 },
}

// Calculate FDR from spur, pinion, and platform internal ratio.
// Returns a formatted string (2 decimal places) or null if inputs are invalid.
export function calcFDR(spurStr, pinionStr, platform) {
  const spur = parseFloat(spurStr)
  const pinion = parseFloat(pinionStr)
  if (!spur || !pinion || pinion === 0) return null
  const gear = PLATFORM_GEARBOX[platform] ?? PLATFORM_GEARBOX.generic
  return ((spur / pinion) * gear.internalRatio).toFixed(2)
}

// ── Platform detection ─────────────────────────────────────────────────────────
// Reads car.make / car.model / car.label to determine which platform-specific
// fields to show. Fields with no `platforms` array show on every platform.
export function detectPlatform(car) {
  if (!car) return 'generic'
  const text = `${car.label ?? ''} ${car.make ?? ''} ${car.model ?? ''}`.toUpperCase()
  if (text.includes('XB4')) return 'xb4'
  if (text.includes('XT2')) return 'xt2'
  if (text.includes('XB2')) return 'xb2'
  if (text.includes('LD3') || text.includes('COUGAR') || (text.includes('SCHUMACHER') && !text.includes('CAT'))) return 'ld3'
  if (text.includes('R1B') || text.includes('R1WURKS') || text.includes('R1 WURKS')) return 'r1b'
  if (text.includes('TLR') || text.includes('LOSI')) {
    if (text.includes('22X') || text.includes('X-4') || text.includes('X4')) return 'tlr22x4'
    return 'tlr22'
  }
  if (text.includes('MUGEN') || text.includes('MBX')) return 'mbx8'
  if (text.includes('SWORKZ') || text.includes('S104') || text.includes('S144') || text.includes('S142') || text.includes('S143')) return 'sworkz'
  if (text.includes('ASSOCIATED') || text.includes('B74') || text.includes('RC10')) return 'b74'
  return 'generic'
}

export const SETUP_SCHEMA = [
  {
    section: 'geometry',
    label: 'Geometry',
    fields: [
      { key: 'rideHeightF', label: 'Ride Height Front', unit: 'mm', tooltip: 'Distance from the lowest chassis point to the ground at the front. Lower ride height improves stability but risks bottoming out on bumps.' },
      { key: 'rideHeightR', label: 'Ride Height Rear', unit: 'mm', tooltip: 'Distance from the lowest chassis point to the ground at the rear. Affects pitch balance and rear traction, especially on jump landings.' },
      { key: 'camberF', label: 'Camber Front', unit: '°', tooltip: 'Angle of the front wheel relative to vertical — negative means the top tilts inward. Negative camber improves cornering grip by keeping the tire flat through body roll.' },
      { key: 'camberR', label: 'Camber Rear', unit: '°', tooltip: 'Angle of the rear wheel relative to vertical. Negative camber increases rear cornering grip; too much reduces straight-line traction.' },
      { key: 'toeF', label: 'Toe Front', unit: '°', tooltip: 'Inward (toe-in) or outward (toe-out) angle of the front wheels. Toe-out sharpens turn-in response; toe-in adds straight-line stability at the cost of agility.' },
      { key: 'toeR', label: 'Toe Rear', unit: '°', tooltip: 'Inward or outward angle of the rear wheels. Rear toe-in adds high-speed stability and predictability; toe-out can cause loose handling.' },
      { key: 'caster', label: 'Caster', unit: '°', tooltip: 'Rearward tilt of the front steering axis. More caster increases steering return-to-center feel and high-speed stability, but can reduce low-speed steering response.' },
      { key: 'wheelbase', label: 'Wheelbase', unit: 'mm', tooltip: 'Distance between front and rear axles. A longer wheelbase adds straight-line stability; a shorter wheelbase makes the car more agile and easier to rotate.' },
      { key: 'rollCenterF', label: 'Roll Center Front', unit: 'mm', tooltip: 'Height of the front roll center above the ground. A higher roll center increases front roll stiffness and transfers weight laterally through the suspension rather than through body lean.' },
      { key: 'rollCenterR', label: 'Roll Center Rear', unit: 'mm', tooltip: 'Height of the rear roll center above the ground. On XRAY platforms auto-calculated from the inner eccentric bushing position. On Schumacher, adjusted via the rear roll centre spacers on the rear hub.' },
      { key: 'rearTrackAdj', label: 'Rear Track Adj', unit: 'mm', platforms: ['xb2', 'xt2', 'xb4'], tooltip: 'Rear track width adjustment from eccentric bushing position. Positive = wider; negative = narrower. Auto-calculated from the inner bushing direction on XRAY platforms (±1.5mm per outer step).' },
      { key: 'casterBushing', label: 'Caster Bushing', type: 'toggle', options: ['0°', '2.5°', '5°'], platforms: ['xb2'], tooltip: 'Angle of the front suspension caster bushing insert. Higher angle increases steering stability and return-to-center feel.' },
      { key: 'camberLinkF', label: 'Camber Link F', type: 'toggle', options: ['1', '2', '3'], tooltip: 'Mounting hole position for the front camber link on the shock tower. Position 1 is innermost; higher numbers move the link outward, changing front camber curve through travel and affecting roll center.' },
      { key: 'camberLinkR', label: 'Camber Link R', type: 'toggle', options: ['1', '2', '3'], tooltip: 'Mounting hole position for the rear camber link. Affects how rear camber changes as the suspension compresses, and the rear roll center height.' },
      { key: 'wheelbaseShimF', label: 'Wheelbase Shim F', type: 'toggle', options: ['0mm', '1mm', '2mm', '3mm', '4mm'], platforms: ['xb2'], tooltip: 'Shim in front of the front arm mount, pushing the front axle forward and increasing wheelbase.' },
      { key: 'wheelbaseShimR', label: 'Wheelbase Shim R', type: 'toggle', options: ['0mm', '1mm'], platforms: ['xb2'], tooltip: 'Shim in front of the rear arm mount, pushing the rear axle rearward and increasing wheelbase.' },
      { key: 'wheelbaseLD3', label: 'Wheelbase', type: 'toggle', options: ['Long', 'Short'], platforms: ['ld3'], tooltip: 'Rear wishbone length setting. Long (base setting) gives the most forward drive and stability on jump landings. Short sharpens rotation and is preferred on tight, technical tracks.' },
      { key: 'kickUp', label: 'Kick-Up', unit: '°', platforms: ['xb2'], tooltip: 'Rearward tilt angle of the front lower suspension arm. More kick-up adds anti-dive geometry and changes how the front responds to braking inputs.' },
      { key: 'longerBushings', label: 'Longer Bushings', type: 'toggle', options: ['Up', 'Down'], platforms: ['xb2'], tooltip: 'Orientation of the longer front suspension pivot bushings. "Up" raises the pivot and front roll center. "Down" lowers both.' },
      { key: 'driveShaftType', label: 'Drive Shaft', type: 'toggle', options: ['CVD', 'ECS'], platforms: ['xb2'], tooltip: 'Front drive shaft joint type. CVD provides smooth power delivery at extreme steering angles; ECS suits wider front-end configurations.' },
      { key: 'driveShaftLength', label: 'Drive Shaft Length', unit: 'mm', platforms: ['xb2'], tooltip: 'Measured length of the front drive shaft. Must be correct for proper plunge and angle across the full range of steering and suspension travel.' },
      { key: 'rearUprightShim', label: 'Rear Upright Shim', unit: 'mm', platforms: ['xb2'], tooltip: 'Shim at the rear upright to adjust axle height and rear camber at static ride height.' },
      { key: 'hubCarrier', label: 'Hub Carrier', type: 'toggle', options: ['0°', '2°'], platforms: ['ld3'], tooltip: 'Front hub carrier toe-in insert angle. 2° adds a small amount of static front toe-in which can improve straight-line stability. 0° is the standard neutral setting.' },
      { key: 'frontPivotBlock', label: 'Pivot Block Angle', type: 'toggle', options: ['0°', '3°'], platforms: ['ld3'], tooltip: 'Angle of the front lower arm pivot block. 3° adds anti-dive geometry under braking and slightly increases effective caster. 0° is the standard baseline setting.' },
      { key: 'frontPivotBlockShim', label: 'Pivot Block Shim', type: 'toggle', options: ['0mm', '0.5mm', '1mm'], platforms: ['ld3'], tooltip: 'Shim thickness under the front pivot block. Adding shim raises the front pivot point, increasing front roll center height and adjusting the caster geometry. 0mm is the baseline; 0.5mm is a common first step on high-grip tracks.' },
      { key: 'diffHeight', label: 'Diff Height', type: 'toggle', options: ['Low', 'High'], platforms: ['ld3'], tooltip: 'Height of the rear differential in the gearbox. Low (base setting) improves bump stability and allows a higher ride height. High suits tracks with larger jumps where the car needs to nose down on landing.' },
      { key: 'hingePinHeight', label: 'Hinge Pin Height', type: 'toggle', options: ['High', 'Low'], platforms: ['ld3'], tooltip: 'Height of the rear lower hinge pin mount. High (factory base) gives the highest rear roll stiffness and most forward drive feeling. Low reduces roll stiffness and can help with rear traction on smoother tracks.' },
      // ── R1WURKS R1B MK1 geometry fields ───────────────────────────────────
      { key: 'cHubCasterR1B', label: 'C-Hub Caster', platforms: ['r1b'], tooltip: 'C-hub caster insert on the R1B MK1. R1WURKS uses interchangeable C-hub inserts to set the caster angle. Higher caster adds return-to-center feel and high-speed stability; lower caster gives a lighter, more direct response.' },
      { key: 'cHubOffset', label: 'C-Hub Offset', platforms: ['r1b'], tooltip: 'C-hub lateral offset on the R1B. Changes front track width and steering geometry slightly.' },
      { key: 'armMountPos', label: 'Arm Mount Position', platforms: ['r1b'], tooltip: 'Front lower arm mount pin position (front/rear hole). Adjusting changes the kick-up angle and effective wheelbase at the front, altering steering response and anti-dive geometry.' },
      { key: 'rackPositionR1B', label: 'Rack Position', platforms: ['r1b'], tooltip: 'Longitudinal position of the steering rack on the R1B. Moving the rack forward or rearward changes bump steer characteristics and Ackermann geometry.' },
      { key: 'noseSteerType', label: 'Nose Steer Type', platforms: ['r1b'], tooltip: 'Nose steer configuration on the R1B MK1. Affects how the front suspension geometry responds to vertical inputs — influences self-steering tendency over bumps.' },
      // ── TLR 22 5.0 / 22X-4 geometry fields ────────────────────────────────
      { key: 'vla', label: 'VLA Setting', type: 'toggle', options: ['Short Arm', 'Long Arm'], platforms: ['tlr22'], tooltip: 'Variable length arm setting on the TLR 22 5.0. Short Arm increases rotation and agility on tight tracks; Long Arm adds stability and forward drive on faster, more open layouts.' },
      { key: 'frontPivotMat', label: 'Front Pivot', type: 'toggle', options: ['Composite', 'Alum', 'Brass'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Material of the front lower suspension pivot block. Aluminium is the standard precision option. Composite allows a small amount of flex for rough-track compliance. Brass is the heaviest and also serves as front-end ballast for weight distribution tuning.' },
      { key: 'pivotHeight', label: 'Pivot Height', type: 'toggle', options: ['SLRC', 'LRC', 'MRC', 'HRC'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Front roll center height via the pivot block insert. SLRC (Super Low Roll Center) → HRC (High Roll Center): lower settings give more body roll and mechanical grip; higher settings stiffen the front end and reduce roll for more consistent corner exit speed.' },
      { key: 'kickShimTLR', label: 'Kick Shim', type: 'toggle', options: ['None', '1mm', '2mm', 'Wedge 20°'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim or wedge under the front pivot block to set kick-up angle. More kick-up adds anti-dive under braking and improves straight-line stability off the jump face. 20° wedge is the aggressive high-caster option for very fast tracks.' },
      { key: 'casterBlockTLR', label: 'Caster Block', type: 'toggle', options: ['0°', '5°'], platforms: ['tlr22'], tooltip: 'C-hub caster block angle on the TLR 22 5.0. 5° is the standard option for most tracks, adding stability and return-to-center feel. 0° gives a lighter, more direct steering response for tight technical layouts.' },
      { key: 'casterBlockTLR22x4', label: 'Caster Block', type: 'toggle', options: ['6°', '9°', '12°'], platforms: ['tlr22x4'], tooltip: 'C-hub caster angle on the TLR 22X-4. 9° is the standard starting point. 12° adds stability at speed on fast, open tracks. 6° sharpens steering response for tight, technical circuits.' },
      { key: 'diffConfigTLR', label: 'Configuration', type: 'toggle', options: ['Laydown', 'Standup'], platforms: ['tlr22'], tooltip: 'Motor/transmission orientation on the TLR 22 5.0. Laydown shifts the motor horizontally, lowering the CG and moving weight forward for more front traction and stability. Standup is the traditional upright layout with a slightly higher CG.' },
      { key: 'diffHeightTLR', label: 'Diff Height', type: 'toggle', options: ['0', '+1', '+1.75', '+2.5', '+3.5'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Rear differential height position on TLR platforms. Raising the diff adjusts anti-squat geometry and rear roll center height simultaneously. 0 is the baseline; higher settings increase forward bite under acceleration and suit high-grip tracks.' },
      { key: 'antiSquatInsert', label: 'Anti-Squat Insert', type: 'toggle', options: ['0', '0.5', '1', '1.5', '2', '2.5', '3'], platforms: ['tlr22'], tooltip: 'Rear anti-squat geometry insert on the TLR 22 5.0. Higher values increase the anti-squat percentage, adding forward drive under acceleration. Values above 2 can cause the car to push or feel nervous off-throttle. 1–1.5 is a typical starting point.' },
      { key: 'toePlate', label: 'Toe Plate', type: 'toggle', options: ['LRC', 'LRC -2°', 'HRC', 'HRC -2°'], platforms: ['tlr22'], tooltip: 'Rear toe plate insert on the TLR 22 5.0. LRC (Low Roll Center) and HRC (High Roll Center) select the rear geometry pivot height. The "-2°" variants reduce static rear toe-in by 2°, suiting high-grip tracks where less toe-in is needed.' },
    ],
  },
  {
    section: 'suspension',
    label: 'Suspension',
    fields: [
      { key: 'springsF', label: 'Springs Front', tooltip: 'Spring rate or color code for the front shocks. Stiffer springs resist chassis dive under braking and reduce front body roll in corners.' },
      { key: 'springsR', label: 'Springs Rear', tooltip: 'Spring rate or color code for the rear shocks. Stiffer springs reduce squat under acceleration and help control rear hop.' },
      { key: 'shockOilF', label: 'Shock Oil Front', unit: 'wt', tooltip: 'Viscosity of the oil inside the front shocks. Heavier (thicker) oil slows suspension movement and smooths out sharp bumps.' },
      { key: 'shockOilR', label: 'Shock Oil Rear', unit: 'wt', tooltip: 'Viscosity of the oil inside the rear shocks. Heavier oil reduces rear hop and squat; lighter oil lets the suspension react faster to the track surface.' },
      { key: 'droopF', label: 'Droop Front', unit: 'mm', tooltip: 'Maximum downward travel of the front suspension from ride height. More droop keeps the front tires in contact over crests and jump faces.' },
      { key: 'droopR', label: 'Droop Rear', unit: 'mm', tooltip: 'Maximum downward travel of the rear suspension from ride height. Affects traction on jump landings and rough terrain.' },
      { key: 'shockPosF', label: 'Shock Position Front', tooltip: 'Mounting hole used on the front shock tower. Moving outboard softens effective rate; moving inboard stiffens it and increases roll resistance.' },
      { key: 'shockPosR', label: 'Shock Position Rear', tooltip: 'Mounting hole used on the rear shock tower. Affects the leverage ratio between the suspension arm and the shock, changing effective spring and damper rate.' },
      { key: 'frontPivot', label: 'Front Pivot', excludePlatforms: ['ld3'], tooltip: 'Angle or position of the front suspension pivot block. Alters the roll center height and how the front geometry reacts during cornering.' },
      { key: 'swayBarF', label: 'Sway Bar Front', excludePlatforms: ['r1b'], tooltip: 'Diameter or position of the front anti-roll bar. A stiffer sway bar reduces body roll and sharpens turn-in, but can make the front feel skittish on rough surfaces.' },
      { key: 'swayBarR', label: 'Sway Bar Rear', excludePlatforms: ['r1b'], tooltip: 'Diameter or position of the rear anti-roll bar. Stiffening the rear bar reduces oversteer; softening it can add rear grip on bumpy tracks.' },
      { key: 'springPreloadF', label: 'Spring Preload Front', tooltip: 'Turns of preload on the front spring collars, counted from zero (collar just touching spring with no compression). Increasing preload raises front ride height without changing spring rate.' },
      { key: 'springPreloadR', label: 'Spring Preload Rear', tooltip: 'Turns of preload on the rear spring collars, counted from zero (collar just touching spring with no compression). Increasing preload raises rear ride height without changing spring rate.' },
      { key: 'antiSquat', label: 'Anti-Squat', unit: '%', excludePlatforms: ['tlr22'], tooltip: 'Percentage of anti-squat geometry in the rear suspension. Higher anti-squat resists rear dive under acceleration. On XRAY platforms determined by eccentric bushing position (auto-calculated). On Schumacher, set via hinge pin height and diff height combination.' },
      { key: 'rearBushingInnerL', label: 'Inner Bushing (L)', type: 'bushing', platforms: ['xb2', 'xt2'], tooltip: 'Eccentric bushing at the inner (forward) pivot of the LEFT rear arm. Affects anti-squat, roll center, track width, and rear toe-in simultaneously.' },
      { key: 'rearBushingInnerR', label: 'Inner Bushing (R)', type: 'bushing', platforms: ['xb2', 'xt2'], tooltip: 'Eccentric bushing at the inner (forward) pivot of the RIGHT rear arm. Typically matched to the left side.' },
      { key: 'rearBushingOuterL', label: 'Outer Bushing (L)', type: 'bushing', platforms: ['xb2', 'xt2'], tooltip: 'Eccentric bushing at the outer (rearward) pivot of the LEFT rear arm. Works in tandem with the inner bushing.' },
      { key: 'rearBushingOuterR', label: 'Outer Bushing (R)', type: 'bushing', platforms: ['xb2', 'xt2'], tooltip: 'Eccentric bushing at the outer (rearward) pivot of the RIGHT rear arm. Typically matched to the left side.' },
      { key: 'suspHolderF', label: 'Susp. Holder RF', type: 'toggle', options: ['Narrow', 'Wide'], platforms: ['xb2', 'xt2'], tooltip: 'Width of the rear suspension holder at the inner front pivot. Narrow pulls the rear arm inward; wide pushes it outward.' },
      { key: 'suspHolderR', label: 'Susp. Holder RR', type: 'toggle', options: ['Narrow', 'Wide'], platforms: ['xb2', 'xt2'], tooltip: 'Width of the rear suspension holder at the inner rear pivot. Paired with the RF holder to set rear track width.' },
      { key: 'downstopShimF', label: 'Downstop Shim Front', unit: 'mm', excludePlatforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim inserted under the front shock piston to limit downward travel. Reducing downstop (more shim) prevents the front suspension from drooping too far, which can help corner entry stability.' },
      { key: 'downstopShimR', label: 'Downstop Shim Rear', unit: 'mm', excludePlatforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim inserted under the rear shock piston to limit downward travel. Controls how far the rear suspension can droop on jump faces and crests.' },
      { key: 'upstopShimF', label: 'Upstop Shim Front', unit: 'mm', excludePlatforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim inserted above the front shock collar to limit upward suspension travel. Restricting upstop reduces chassis roll and bottoming, but can make the front feel harsh on large impacts.' },
      { key: 'upstopShimR', label: 'Upstop Shim Rear', unit: 'mm', excludePlatforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim inserted above the rear shock collar to limit upward suspension travel. Helps control rear squat under heavy acceleration and prevents chassis contact on big landings.' },
      { key: 'shockPistonSize', label: 'Shock Piston Bore', type: 'toggle', options: ['1.6mm', '1.7mm'], platforms: ['xb2'], tooltip: 'Diameter of the holes in the shock piston. Larger holes (1.7mm) soften damping; smaller holes (1.6mm) stiffen it.' },
      { key: 'shockPistonHoles', label: 'Shock Piston Holes', type: 'toggle', options: ['3-hole', '6-hole'], platforms: ['xb2'], tooltip: 'Number of holes in the shock piston. More holes (6) reduce damping resistance; fewer holes (3) increase it.' },
      { key: 'shockPistonLD3', label: 'Shock Piston', platforms: ['ld3'], tooltip: 'Piston size and hole configuration for the Schumacher 13mm big bore shocks. e.g. "1.3×3" or "1.4×4". Lighter oil with more holes suits smooth tracks; heavier with fewer holes suits rough or high-grip surfaces.' },
      { key: 'shockBodyF', label: 'Shock Body Front', type: 'toggle', options: ['Long', 'Short'], tooltip: 'Length of the front shock body. A longer body provides more oil volume and a longer shaft stroke, allowing more suspension travel.' },
      { key: 'shockBodyR', label: 'Shock Body Rear', type: 'toggle', options: ['Long', 'Short'], tooltip: 'Length of the rear shock body. Match to the desired travel and spring length for your track conditions.' },
      { key: 'shockShaftF', label: 'Shock Shaft Front', type: 'toggle', options: ['Long', 'Short'], tooltip: 'Length of the front shock shaft. Paired with the shock body length to set total shock stroke.' },
      { key: 'shockShaftR', label: 'Shock Shaft Rear', type: 'toggle', options: ['Long', 'Short'], tooltip: 'Length of the rear shock shaft. Affects droop and total rear suspension travel.' },
      { key: 'shockTowerF', label: 'Shock Tower Front', type: 'toggle', options: ['Graphite', 'Composite'], tooltip: 'Material of the front shock tower. Graphite is stiffer and more precise; composite absorbs vibration and is more forgiving on rough tracks.' },
      { key: 'shockTowerR', label: 'Shock Tower Rear', type: 'toggle', options: ['Graphite', 'Composite'], tooltip: 'Material of the rear shock tower. Graphite towers increase rear stiffness and steering precision; composite allows slightly more compliance for high-traction tracks.' },
      { key: 'rollCenterHolderFMat', label: 'Front RC Holder', type: 'toggle', options: ['Composite', 'ALU'], platforms: ['xb2'], tooltip: 'Material of the front roll center holder. Composite has 2 hole positions (Low/High). The ALU option adds a third middle position for finer adjustment. ALU is stiffer for more direct steering response.' },
      { key: 'rollCenterHolderFPos', label: 'Front RC Holder Pos', type: 'toggle', options: ['Low', 'Mid', 'High'], platforms: ['xb2'], tooltip: 'Hole position on the front roll center holder. Low lowers the front roll center for a more neutral feel. High raises it, stiffening the front and adding bite. Mid is only available with the ALU 3-hole piece.' },
      { key: 'rollCenterHolderRMat', label: 'Rear RC Holder', type: 'toggle', options: ['Composite', 'ALU'], platforms: ['xb2'], tooltip: 'Material of the rear roll center holder. The ALU piece has 3 holes in a triangular layout for finer roll center adjustment. Composite has 2 positions.' },
      { key: 'rollCenterHolderRPos', label: 'Rear RC Holder Pos', type: 'toggle', options: ['Low', 'Mid', 'High'], platforms: ['xb2'], tooltip: 'Hole position on the rear roll center holder (triangular ALU layout). Low = lowest roll center, softer feel. High = highest, most roll stiffness and rear bite. Mid is the intermediate position on the ALU 3-hole piece.' },
      { key: 'casterBlock', label: 'Caster Block', type: 'toggle', options: ['0°', '4°', '8°'], platforms: ['xb2'], tooltip: 'Angle of the front C-hub / caster block on XRAY platforms. Sets the base caster angle before fine-tuning with the caster bushing insert.' },
      { key: 'casterBlockLD3', label: 'Caster Block', type: 'toggle', options: ['5°', '10°', '15°', '20°'], platforms: ['ld3'], tooltip: 'Caster block angle on the Schumacher Cougar LD3. Higher angles (15–20°) add stability and return-to-center feel on fast tracks. Lower angles (5–10°) give a more direct, responsive steering feel on tight tracks. Kit default is 10°.' },
      // ── TLR 22 5.0 / 22X-4 suspension fields ──────────────────────────────
      { key: 'limiterIntF', label: 'Limiter Int. F', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'Internal shock limiter length on the front shock shaft. Controls maximum upward travel (compression). A shorter internal limiter reduces compression travel, helping the chassis stay planted on smooth high-grip tracks.' },
      { key: 'limiterExtF', label: 'Limiter Ext. F', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'External shock limiter on the front shock body. Controls maximum downward travel (droop/extension). More droop keeps tires in contact on jump faces and crests; less droop adds stability on flat high-speed tracks.' },
      { key: 'limiterIntR', label: 'Limiter Int. R', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'Internal shock limiter length on the rear shock shaft. Controls maximum rear upward travel. Reducing rear compression travel limits squat under acceleration and helps control rear hop.' },
      { key: 'limiterExtR', label: 'Limiter Ext. R', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'External shock limiter on the rear shock. Controls rear droop. More rear droop maintains traction on rough or bumpy tracks; less droop suits smooth, high-grip surfaces.' },
      { key: 'strokeF', label: 'Shock Stroke F', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'Total travel of the front shock from full compression to full extension. Determined by shock body length, shaft length, and limiter settings together. Set to match the suspension geometry for the track.' },
      { key: 'strokeR', label: 'Shock Stroke R', unit: 'mm', platforms: ['tlr22', 'tlr22x4'], tooltip: 'Total travel of the rear shock. Longer stroke suits rougher tracks with larger jumps; shorter stroke improves consistency on smoother layouts.' },
      { key: 'eyeletF', label: 'Eyelet Front', type: 'toggle', options: ['Std', '+2mm'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Front shock eyelet length. The +2mm eyelet drops the lower shock mount, effectively raising the motion ratio and slightly stiffening the effective spring rate. Std is the baseline.' },
      { key: 'eyeletR', label: 'Eyelet Rear', type: 'toggle', options: ['Std', '+2mm'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Rear shock eyelet length. +2mm adjusts the rear shock mounting height and leverage ratio, slightly increasing the effective spring rate and changing shock angle.' },
      { key: 'camberBlockSpacer', label: 'Camber Block Spacer', type: 'toggle', options: ['1mm down', '0mm', '1mm up'], platforms: ['tlr22', 'tlr22x4'], tooltip: 'Shim direction on the rear camber block on TLR platforms. Moving up raises the outer camber link mount, increasing rear roll center height and adding rear grip. Moving down lowers the roll center for a softer, more forgiving rear end.' },
      { key: 'shockMountRearPos', label: 'Shock Mount Rear', type: 'toggle', options: ['Front Hole', 'Rear Hole'], platforms: ['tlr22'], tooltip: 'Which hole on the TLR 22 5.0 rear shock tower is used. Front hole softens the effective rate and increases droop; rear hole stiffens the rate and suits high-grip surfaces.' },
      { key: 'shockShaftDia', label: 'Shock Shaft Dia.', type: 'toggle', options: ['3.0mm', '3.5mm'], platforms: ['tlr22x4'], tooltip: 'Shock shaft diameter on the TLR 22X-4. 3.5mm shafts are stiffer and more resistant to flex under load, preferred on high-traction tracks. 3.0mm is lighter and more compliant.' },
      { key: 'springCupPos', label: 'Spring Cup Pos.', type: 'toggle', options: ['Low', 'Mid', 'High'], platforms: ['tlr22x4'], tooltip: 'Height of the spring cup on TLR 22X-4 shocks. Adjusting the cup height changes spring preload and effective ride height without altering the spring rate. Low increases preload; High reduces it.' },
      // ── R1WURKS R1B MK1 suspension fields ─────────────────────────────────
      { key: 'rollBarThicknessF', label: 'Roll Bar Thickness F', unit: 'mm', platforms: ['r1b'], tooltip: 'Diameter of the front anti-roll bar on the R1B MK1. A thicker bar is stiffer and resists body roll more. Common values are 1.0mm–1.6mm; thicker suits high-grip tracks where roll control is more important than mechanical grip.' },
      { key: 'rollBarStiffF', label: 'Roll Bar Stiffness F', type: 'toggle', options: ['Soft', 'Medium', 'Stiff'], platforms: ['r1b'], tooltip: 'Front roll bar stiffness setting on the R1B MK1. Stiffer reduces front body roll and adds bite on high-traction tracks. Soft allows more chassis flex and mechanical grip on looser or rougher surfaces.' },
      { key: 'rollBarThicknessR', label: 'Roll Bar Thickness R', unit: 'mm', platforms: ['r1b'], tooltip: 'Diameter of the rear anti-roll bar on the R1B MK1. Increasing rear bar thickness reduces oversteer; decreasing it softens the rear end for added traction on rough tracks.' },
      { key: 'rollBarStiffR', label: 'Roll Bar Stiffness R', type: 'toggle', options: ['Soft', 'Medium', 'Stiff'], platforms: ['r1b'], tooltip: 'Rear roll bar stiffness on the R1B MK1. Stiffening reduces oversteer; softening helps rear traction on bumpy or loose surfaces.' },
      { key: 'diffStiffnessF', label: 'Diff Stiffness (F)', type: 'toggle', options: ['Soft', 'Medium', 'Stiff'], platforms: ['r1b'], tooltip: 'Front differential stiffness/preload on the R1B MK1. Stiffer locks the diff more, adding stability and reducing wheel spin on throttle. Softer allows the wheels to differentiate more freely for a looser, more rotational feel.' },
      { key: 'diffStiffnessR', label: 'Diff Stiffness (R)', type: 'toggle', options: ['Soft', 'Medium', 'Stiff'], platforms: ['r1b'], tooltip: 'Rear differential stiffness/preload on the R1B MK1. Stiffer rear diff adds traction under acceleration by transferring power to both rear wheels more equally. Softer allows the car to rotate more freely.' },
      { key: 'shockMountBearing', label: 'Shock Mount Bearing', type: 'toggle', options: ['Yes', 'No'], platforms: ['r1b'], tooltip: 'Whether the R1B shock mount bearing insert is installed. The bearing reduces friction in the shock mounting pivot, allowing the shock to work more freely and consistently over bumps.' },
      { key: 'halfShaftBearing', label: 'Half Shaft Bearing', type: 'toggle', options: ['Yes', 'No'], platforms: ['r1b'], tooltip: 'Whether the optional half shaft bearing is fitted on the R1B rear axle. The bearing reduces friction in the outboard drive shaft joint, which can improve rear traction consistency.' },
      { key: 'pumpShockSpring', label: 'Pump Shock Spring', platforms: ['r1b'], tooltip: 'Spring rate or type of the R1B pump shock. The pump shock is a small secondary damper unique to the R1B that provides progressive response to sharp bumps without affecting main shock tune.' },
      { key: 'shockLengthF', label: 'Shock Length F', unit: 'mm', platforms: ['r1b'], tooltip: 'Total length of the front shock assembly on the R1B MK1. Used to set correct ride height and suspension travel for the front end.' },
      { key: 'shockLengthR', label: 'Shock Length R', unit: 'mm', platforms: ['r1b'], tooltip: 'Total length of the rear shock assembly on the R1B. Affects rear ride height and droop range.' },
      { key: 'bladderTypeR1B', label: 'Bladder Type', type: 'toggle', options: ['Bladder', 'Emulsion'], platforms: ['r1b'], tooltip: 'Shock bladder style on the R1B MK1. Bladder shocks maintain constant pressure for consistent damping throughout a run. Emulsion mixes air and oil for a slightly more progressive feel on rough tracks.' },
      { key: 'tBar', label: 'T-Bar', platforms: ['r1b'], tooltip: 'T-bar specification on the R1B MK1. The T-bar is the primary chassis flex control element. Softer T-bars allow more chassis flex for rough tracks and mechanical grip. Stiffer suits smooth, high-grip surfaces. e.g. "Super Light Lock-out", "Light", "Medium".' },
      { key: 'chassisWeights', label: 'Chassis Weights', platforms: ['r1b'], tooltip: 'Optional ballast weights added to the R1B chassis for weight distribution tuning. e.g. "2× 14.7g Tungsten under chassis brace". Used to reach minimum weight class and shift CG.' },
    ],
  },
  {
    section: 'chassis',
    label: 'Chassis',
    fields: [
      { key: 'upperDeck', label: 'Upper Deck', type: 'toggle', options: ['Medium', 'Hard'], platforms: ['xb2'], tooltip: 'Stiffness of the upper chassis deck plate. A harder deck transfers more torsional load and stiffens the chassis overall. A softer/medium deck allows controlled flex that can improve grip on rough or low-bite tracks.' },
      { key: 'flexLinkage', label: 'Flex Linkage', type: 'toggle', options: ['Yes', 'No'], platforms: ['xb2'], tooltip: 'Whether a flex linkage is installed in the drivetrain (XRAY XB2 feature). Allows a small amount of twist between front and rear drivetrain, reducing binding and letting the chassis flex.' },
      { key: 'raisingGearbox', label: 'Raising Gearbox', type: 'toggle', options: ['0mm', '2mm', '4mm'], platforms: ['xb2'], tooltip: 'Height of the center gearbox above the chassis floor. Raising lowers the CG and changes driveshaft angles. 0mm is preferred for most tracks.' },
      { key: 'chassisSpec', label: 'Chassis Spec', type: 'toggle', options: ['LD3M', 'LD3D', 'LD3S'], platforms: ['ld3'], tooltip: 'Which Cougar LD3 chassis specification. LD3M (laydown) suits medium/high-grip astro and carpet. LD3D (layback) suits low-grip dirt and wet astro. LD3S is the lightweight stock class variant.' },
      { key: 'sidePods', label: 'Side Pods', type: 'toggle', options: ['Standard', 'Removed'], platforms: ['ld3'], tooltip: 'Whether the optional side pods are fitted. Side pods protect the chassis and can add a small amount of stiffness. Removing them saves weight and allows more chassis flex.' },
      { key: 'steeringPlate', label: 'Steering Plate', type: 'toggle', options: ['Composite', 'ALU'], tooltip: 'Material of the steering bellcrank plate. Composite is lighter and absorbs impact better; aluminum provides a stiffer, more direct steering feel. ALU is common on high-grip tracks where precise response is more important than weight.' },
      { key: 'ackermannShim', label: 'Ackermann Shim', unit: 'mm', tooltip: 'Shim thickness used to adjust Ackermann steering geometry at the bellcrank. More Ackermann causes the inner wheel to steer more sharply than the outer, improving low-speed turn-in. Less Ackermann suits faster, sweeping tracks.' },
      { key: 'bumpSteerShim', label: 'Bump Steer Shim', unit: 'mm', tooltip: 'Shim that adjusts the height of the steering bellcrank relative to the steering arms. Changing this height reduces bump steer — the tendency of the front wheels to change toe-in as the suspension compresses. Even bump steer gives more predictable handling over rough surfaces.' },
      { key: 'upperBraceScrew', label: 'Upper Brace Screw', type: 'toggle', options: ['Yes', 'No'], tooltip: 'Whether the motor mount upper brace screw is installed. Installing this screw ties the motor mount to the chassis brace, stiffening the rear section of the chassis and reducing flex around the drivetrain area.' },
      { key: 'chassisMat', label: 'Chassis Material', type: 'toggle', options: ['2.0mm', '2.5mm'], tooltip: 'Thickness of the main chassis plate. A thinner 2.0mm chassis flexes more for added mechanical grip on rough or bumpy tracks. A stiffer 2.5mm chassis is preferred on smooth, high-grip surfaces where chassis roll needs to be minimized.' },
      { key: 'chassisBrace', label: 'Chassis Brace', type: 'toggle', options: ['Standard', 'Hard'], tooltip: 'Stiffness of the chassis brace insert (X-brace or bulkhead brace). A harder brace ties the chassis plates together more rigidly, reducing overall flex and suiting higher-grip tracks.' },
      { key: 'graphiteGuardBrace', label: 'Graphite Guard Brace', type: 'toggle', options: ['Yes', 'No'], tooltip: 'Whether the optional graphite guard brace is installed. This brace reinforces the front chassis area, adding stiffness and protection. Removing it allows slightly more chassis flex.' },
      { key: 'batteryStrap', label: 'Battery Strap', type: 'toggle', options: ['Standard', 'Hard'], tooltip: 'Stiffness of the battery hold-down strap. A harder strap also acts as a chassis brace, stiffening the mid-section of the car. Standard strap is softer and allows more chassis movement.' },
      { key: 'frontArm', label: 'Front Arm', type: 'toggle', options: ['Narrow', 'Wide'], tooltip: 'Width configuration of the front lower suspension arm. Wide arms push the front wheels outward, increasing front track width and changing front roll center height. Narrow arms suit tighter, more technical tracks.' },
      { key: 'rearArmType', label: 'Rear Arm Type', type: 'toggle', options: ['Standard', 'Hard'], tooltip: 'Stiffness of the rear suspension arm. Hard arms resist twisting under load for more consistent geometry, preferred on high-grip tracks. Standard arms flex slightly for extra mechanical grip on looser or rougher surfaces.' },
      { key: 'armMount', label: 'Arm Mount', type: 'toggle', options: ['Standard', 'Hard'], tooltip: 'Material/stiffness of the suspension arm pivot mounts. Hard mounts reduce slop and maintain precise geometry; standard mounts offer a small amount of compliance that can smooth out rough tracks.' },
      { key: 'servoPosition', label: 'Servo Position', type: 'toggle', options: ['Forward', 'Rear'], tooltip: 'Longitudinal mounting position of the steering servo. Moving the servo forward shifts weight to the front and can change bump steer characteristics. Rear position keeps weight rearward for better traction.' },
      { key: 'ackermannSlot', label: 'Ackermann Slot', type: 'toggle', options: ['1', '2', '3', '4'], tooltip: 'Slot position of the steering extension link that sets Ackermann geometry. Higher slot numbers increase Ackermann effect — the inner wheel turns more than the outer on a corner. More Ackermann suits tight, technical tracks; less suits fast, sweeping layouts.' },
      { key: 'balanceF', label: 'Weight Balance F', unit: 'mm', tooltip: 'Distance of the battery or ballast from the front axle, used to calculate front weight distribution. Logged for reference when comparing setups.' },
      { key: 'balanceR', label: 'Weight Balance R', unit: 'mm', tooltip: 'Distance of the battery or ballast from the rear axle. Combined with front balance reading to determine the car\'s overall weight distribution percentage.' },
      { key: 'sideGuard', label: 'Side Guard', type: 'toggle', options: ['Yes', 'No'], tooltip: 'Whether optional side guards are installed. Side guards protect the chassis sides from roost and side impacts; removing them saves weight.' },
      // ── R1WURKS R1B MK1 chassis fields ────────────────────────────────────
      { key: 'chassisBraceR1B', label: 'Chassis Brace', type: 'toggle', options: ['Soft', 'Medium', 'Hard'], platforms: ['r1b'], tooltip: 'Stiffness of the R1B chassis brace. Harder brace ties the chassis plates together more rigidly for high-grip tracks. Softer allows chassis flex that helps mechanical grip on rough or low-traction surfaces.' },
      { key: 'sideRailStiff', label: 'Side Rail Stiffness', type: 'toggle', options: ['Soft', 'Medium', 'Hard'], platforms: ['r1b'], tooltip: 'Stiffness of the side rails on the R1B MK1. Stiffer rails reduce lateral chassis flex for more precise geometry; softer allows compliance on rough tracks.' },
      { key: 'frontBraceR1B', label: 'Front Brace', type: 'toggle', options: ['Yes', 'No'], platforms: ['r1b'], tooltip: 'Whether the optional front chassis brace is installed on the R1B. Adding the front brace stiffens the nose section of the chassis, improving steering consistency on high-grip surfaces.' },
      { key: 'rearBraceR1B', label: 'Rear Brace', type: 'toggle', options: ['Yes', 'No'], platforms: ['r1b'], tooltip: 'Whether the rear chassis brace is installed on the R1B. The rear brace stiffens the chassis around the rear drivetrain, improving rear traction consistency and reducing flex on smooth, high-bite tracks.' },
      { key: 'noseWeightR1B', label: 'Nose Weight', unit: 'g', platforms: ['r1b'], tooltip: 'Ballast weight added to the nose/front chassis section of the R1B. Used to increase front traction, tune weight distribution, and reach minimum class weight. Moves CG forward.' },
      { key: 'ballastLocationR1B', label: 'Ballast Location', platforms: ['r1b'], tooltip: 'Position(s) of any additional ballast weights on the R1B. e.g. "Under chassis brace", "Nose". Affects weight distribution and CG height.' },
      { key: 'batteryLayout', label: 'Battery Layout', type: 'toggle', options: ['Saddle', 'Shorty', 'Square'], tooltip: 'Physical orientation and shape of the battery pack. Saddle packs sit low and wide across the chassis centerline; shorty packs are compact and allow more chassis flex; square packs offer a balance. Affects weight distribution and CG height.' },
      { key: 'batterySize', label: 'Battery Size', tooltip: 'Battery pack capacity and dimensions (e.g., 4000mAh 2S). Larger batteries add weight but provide more consistent power across a full main. Note format and size for electrical safety checks.' },
      { key: 'frontWing', label: 'Front Wing', type: 'toggle', options: ['Yes', 'No'], excludeClasses: ['Stadium Truck', 'Truggy'], tooltip: 'Whether a front wing is installed. A front wing adds aerodynamic downforce at the nose, improving front grip at speed. It also adds weight at the front, affecting handling balance.' },
      { key: 'wingPosition', label: 'Wing Position', type: 'toggle', options: ['Low', 'High'], tooltip: 'Height of the rear wing mount position. Higher wing adds more downforce at speed for added stability on fast tracks; lower wing reduces drag and suits tighter, lower-speed layouts.' },
      { key: 'wingCuttingLine', label: 'Wing Cutting Line', type: 'toggle', options: ['Stock', 'Cut 1', 'Cut 2'], tooltip: 'Which pre-marked cutting line on the rear wing is used to trim wing area. Smaller wing = less downforce and drag; stock (uncut) = maximum downforce. Most tracks use Cut 1 as a starting point.' },
    ],
  },
  {
    section: 'drivetrain',
    label: 'Drivetrain',
    fields: [
      { key: 'weightReady', label: 'Car Weight', unit: 'g', tooltip: 'Measured race-ready with battery, body, tires, and transponder. ROAR/IFMAR minimums (stock and modified): 1474g (2WD Buggy), 1588g (4WD Buggy), 1700g (2WD & 4WD Stadium Truck). Add ballast to meet the minimum; going under disqualifies you.' },
      { key: 'spur', label: 'Spur Gear', unit: 'T', tooltip: 'Number of teeth on the main spur gear. Combined with the pinion (electric) or clutch bell (nitro), determines the final gear ratio and motor load.' },
      { key: 'pinion', label: 'Pinion Gear', unit: 'T', excludePlatforms: ['mbx8'], tooltip: 'Number of teeth on the motor pinion gear. A larger pinion raises top speed but increases motor temperature and reduces acceleration.' },
      { key: 'clutchBell', label: 'Clutch Bell', unit: 'T', platforms: ['mbx8'], tooltip: 'Number of teeth on the nitro engine clutch bell gear. Used with the spur gear to calculate the final drive ratio (FDR = Spur ÷ Clutch Bell × internal ratio).' },
      { key: 'fdr', label: 'FDR', calculated: true, tooltip: 'Final drive ratio — the total gear reduction from motor to wheels. Auto-calculated from Spur ÷ Pinion (or Clutch Bell for nitro) × internal gearbox ratio. Lower FDR = more torque; higher = more top speed. You can override the calculated value by typing directly.' },
      { key: 'diffTypeF', label: 'Diff Type Front', type: 'toggle', options: ['Ball', 'Gear'], requires4wd: true, tooltip: 'Type of front differential on 4WD platforms. Ball diff is lighter and more tunable; gear diff is more durable and maintains consistent action under power.' },
      { key: 'diffGearMaterialF', label: 'Front Gear Material', type: 'toggle', options: ['Composite', 'Graphite', 'Steel'], requires4wd: true, showIf: { field: 'diffTypeF', value: 'Gear' }, tooltip: 'Material of the front gear differential internals. Composite is the lightest baseline; Graphite is stiffer and more precise; Steel is most durable under high power.' },
      { key: 'diffGearCountF', label: 'Front Gear Count', type: 'toggle', options: ['2 gear', '4 gear'], requires4wd: true, showIf: { field: 'diffTypeF', value: 'Gear' }, tooltip: 'Number of satellite gears in the front gear diff. 4-gear gives smoother, more consistent action; 2-gear gives a snappier response.' },
      { key: 'diffFluidF', label: 'Diff Fluid Front', unit: 'wt', requires4wd: true, hideIf: { field: 'diffTypeF', value: 'Ball' }, tooltip: 'Viscosity of fluid in the front differential. Thicker fluid locks the front diff more, improving straight-line traction and reducing understeer.' },
      { key: 'diffTypeC', label: 'Diff Type Center', type: 'toggle', options: ['Ball', 'Gear'], requires4wd: true, tooltip: 'Type of center differential on 4WD platforms. Controls the front-to-rear power split. Ball diff is adjustable via preload; gear diff is more consistent.' },
      { key: 'diffGearMaterialC', label: 'Center Gear Material', type: 'toggle', options: ['Composite', 'Graphite', 'Steel'], requires4wd: true, showIf: { field: 'diffTypeC', value: 'Gear' }, tooltip: 'Material of the center gear differential internals.' },
      { key: 'diffGearCountC', label: 'Center Gear Count', type: 'toggle', options: ['2 gear', '4 gear'], requires4wd: true, showIf: { field: 'diffTypeC', value: 'Gear' }, tooltip: 'Number of satellite gears in the center gear diff.' },
      { key: 'diffFluidC', label: 'Diff Fluid Center', unit: 'wt', requires4wd: true, hideIf: { field: 'diffTypeC', value: 'Ball' }, tooltip: 'Viscosity of fluid in the center differential (4WD). Controls the front-to-rear power split and has a large effect on overall handling balance.' },
      { key: 'diffFluidR', label: 'Diff Fluid Rear', unit: 'wt', hideIf: { field: 'diffType', value: 'Ball' }, tooltip: 'Viscosity of fluid in the rear differential. Thicker fluid locks the rear diff, adding traction under acceleration but reducing the car\'s ability to rotate.' },
      { key: 'slipper', label: 'Slipper Setting', tooltip: 'Clutch setting that allows the drivetrain to slip under sudden power. Protects gears and tunes power delivery off jump faces and out of corners.' },
      { key: 'motor', label: 'Motor', tooltip: 'Motor specification (turn count for brushed; turn or KV for brushless). Determines power band, torque, and which class the car is eligible for.' },
      { key: 'beltTension', label: 'Belt Tension', tooltip: 'Tension of the main drive belt. Too loose causes slippage and power loss; too tight increases drag and accelerates belt and pulley wear.', requires4wd: true },
      { key: 'diffType', label: 'Diff Type', type: 'toggle', options: ['Ball', 'Gear'], tooltip: 'Type of rear differential. Ball differentials are lighter and more tunable via preload spring tension; gear diffs are more durable and consistent under high-power abuse.' },
      { key: 'diffGearMaterial', label: 'Gear Diff Material', type: 'toggle', options: ['Composite', 'Graphite', 'Steel'], showIf: { field: 'diffType', value: 'Gear' }, tooltip: 'Material of the gear differential internals. Composite (plastic) is the lightest and most common baseline. Graphite is stiffer and more precise, suited to high-traction tracks. Steel is the most durable and maintains consistent action under high power, preferred for modified class.' },
      { key: 'diffGearCount', label: 'Gear Diff Count', type: 'toggle', options: ['2 gear', '4 gear'], showIf: { field: 'diffType', value: 'Gear' }, tooltip: 'Number of satellite/planetary gears inside the gear differential. 4-gear diffs provide smoother, more consistent action. 2-gear diffs have a slightly sharper, snappier response off-power and are preferred by some drivers on high-grip tracks.' },
      { key: 'satelliteGears', label: 'Satellite Gears', unit: 'T', hideIf: { field: 'diffType', value: 'Ball' }, tooltip: 'Number of teeth on the differential satellite gears. Changing satellite gear ratio affects the diff action and power split sensitivity.' },
      { key: 'gearBox', label: 'Gearbox', type: 'toggle', options: ['Standard', 'Low Profile'], tooltip: 'Gearbox type or height. A low-profile gearbox lowers the CG by reducing drivetrain height, which can improve stability and handling on high-grip tracks.' },
      { key: 'motorPosition', label: 'Motor Position', type: 'toggle', options: ['Rear', 'Forward'], tooltip: 'Longitudinal position of the motor. Moving the motor forward shifts weight distribution toward the front, improving steering and front traction. Rear position adds rear traction and stability.' },
    ],
  },
  {
    section: 'electronics',
    label: 'Electronics',
    fields: [
      { key: 'esc', label: 'ESC', tooltip: 'Electronic speed controller model and key settings. Controls throttle curve, braking force, and motor timing advance.' },
      { key: 'servo', label: 'Servo', tooltip: 'Steering servo model. Speed and torque rating determine how quickly and firmly the front wheels respond to steering input.' },
      { key: 'dragBrake', label: 'Drag Brake', unit: '%', tooltip: 'Braking force applied automatically when the throttle is fully released. Higher drag brake slows the car between corners and improves corner entry stability.' },
      { key: 'throttleRate', label: 'Throttle Rate', tooltip: 'How aggressively the ESC ramps up power from zero. A slower rate reduces wheel spin on slippery surfaces; faster rate gives snappier acceleration.' },
      { key: 'motorTiming', label: 'Motor Timing', unit: '°', tooltip: 'Advance angle of the motor\'s timing. Higher timing increases peak power and RPM but also heat; lower timing runs cooler and more efficiently.' },
      { key: 'pwmFreq', label: 'PWM Frequency', unit: 'Hz', tooltip: 'Pulse width modulation frequency the ESC uses to control the motor. Higher frequencies (e.g., 32 kHz) produce smoother power delivery and less motor noise.' },
      { key: 'battery', label: 'Battery', tooltip: 'Battery specification including cell count, capacity (mAh), and C-rating. Higher C-rating and capacity support more sustained power delivery.' },
      { key: 'receiver', label: 'Receiver', tooltip: 'Radio receiver model and protocol. Documents the communication system and helps troubleshoot range or interference issues.' },
    ],
  },
  {
    section: 'tires',
    label: 'Tires & Body',
    fields: [
      { key: 'tireFront', label: 'Tire Front', tooltip: 'Tire model used at the front. Tread pattern should match the track surface — open tread for loose dirt, rib or pin for packed clay or carpet.' },
      { key: 'tireRear', label: 'Tire Rear', tooltip: 'Tire model used at the rear. Rear tires carry most of the drive load, so compound and tread choice significantly affect traction and consistency.' },
      { key: 'compoundF', label: 'Compound Front', tooltip: 'Rubber compound hardness at the front. Softer compounds grip more in cooler or lower-traction conditions; harder compounds last longer and suit high-grip tracks.' },
      { key: 'compoundR', label: 'Compound Rear', tooltip: 'Rubber compound hardness at the rear. Match to surface temperature and traction level — softer for cold or dusty conditions, harder for high-grip surfaces.' },
      { key: 'insertF', label: 'Insert Front', tooltip: 'Foam insert type or firmness used inside the front tires. Firmer inserts provide more support and consistent feel; softer inserts allow more sidewall flex and grip.' },
      { key: 'insertR', label: 'Insert Rear', tooltip: 'Foam insert type or firmness used inside the rear tires. Affects traction and stability under acceleration — softer for more bite, firmer for less hop.' },
      { key: 'body', label: 'Body', tooltip: 'Body shell model. Affects aerodynamic downforce, weight distribution, and driver visibility during racing.' },
      { key: 'wing', label: 'Wing', tooltip: 'Wing model or angle setting. More wing angle adds rear downforce and stability at speed, at the cost of slightly higher drag.' },
    ],
  },
  {
    section: 'track',
    label: 'Track & Event',
    fields: [
      { key: 'trackName', label: 'Track Name', tooltip: 'Name of the track or facility. Used to organize and recall setups when returning to the same venue.' },
      { key: 'eventName', label: 'Event Name', tooltip: 'Name of the race or practice session, e.g. "Spring Regional" or "Tuesday Night Practice".' },
      { key: 'layoutNotes', label: 'Layout Notes', tooltip: 'Notes on the track layout — tight or open, technical sections, jump sequences. Useful context for the AI advisor.' },
      { key: 'class', label: 'Class', tooltip: 'The race class you competed in at this event. May differ from your car\'s primary class if running multiple classes.' },
      { key: 'date', label: 'Date', type: 'datepicker', wide: true, tooltip: 'Date(s) of the event. Tap any day to select it — tap again to deselect. Multi-day events can span multiple dates.' },
      { key: 'result', label: 'Result', tooltip: 'Your finishing position or heat results. Logged here for reference when reviewing past setups.' },
      { key: 'bestLapTime', label: 'Best Lap Time', tooltip: 'Your best individual lap time at this event. Use format M:SS.mmm (e.g., 0:24.381). Useful for comparing setups across sessions at the same track.' },
      { key: 'qualifyPosition', label: 'Qualify Position', tooltip: 'Your starting position for the main event, determined by qualifying results. Useful context when evaluating how your setup performed relative to the competition.' },
      { key: 'trackSize', label: 'Track Layout', type: 'toggle', options: ['Open', 'Medium', 'Tight'], tooltip: 'General layout character of the track. Open tracks feature long straights and sweeping corners — favor high-speed stability setups. Tight tracks have short straights and sharp turns — favor rotation and agility.' },
      { key: 'traction', label: 'Traction Level', type: 'toggle', options: ['Very Low', 'Low', 'Medium', 'High', 'Very High'], tooltip: 'Overall grip level of the track surface. Very high traction calls for stiffer springs and less aggressive tires. Very low traction favors softer setups with more mechanical grip.' },
      { key: 'surfaceType', label: 'Surface', type: 'toggle', options: ['Clay', 'Carpet', 'Astroturf', 'Dirt'], tooltip: 'Track surface material. Drives fundamental setup decisions — carpet and clay typically favor different tire compounds, wing levels, and chassis stiffness.' },
      { key: 'surfaceCondition', label: 'Conditions', type: 'toggle', options: ['Blue Groove', 'Hard Packed', 'Dry', 'Dusty', 'Loamy', 'Wet'], tooltip: 'Track condition during the session. Blue groove (shiny rubber buildup) gives maximum grip; dusty or wet conditions require significant setup adjustments.' },
    ],
  },
]

export const FIELD_LOOKUP = Object.fromEntries(
  SETUP_SCHEMA.flatMap(s => s.fields.map(f => [`${s.section}.${f.key}`, { ...f, section: s.section }]))
)
