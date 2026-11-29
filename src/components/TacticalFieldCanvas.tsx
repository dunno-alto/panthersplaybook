import React, { useRef, useState } from 'react';
import {
  DEFENSIVE_FRONTS,
  DefensiveFrontId,
  DiveKeyBehavior,
  EleventhPlayerMode,
  PitchKeyBehavior,
  PlayDefinition,
  Point,
  PowerPassReceiverOption,
  TargetSide,
  XPlayerMode,
  ZAlignmentSide,
  getBaseOffensiveAlignment,
} from '../data/veerPlaybookData';

export interface CoachNotation {
  id: string;
  type?: 'arrow' | 'freehand';
  start?: Point;
  end?: Point;
  points?: Point[];
  color: string;
  width?: number;
}

interface TacticalFieldCanvasProps {
  play: PlayDefinition;
  frontId: DefensiveFrontId;
  diveBehavior: DiveKeyBehavior;
  pitchBehavior: PitchKeyBehavior;
  eleventhMode: EleventhPlayerMode;
  xMode?: XPlayerMode;
  zSide?: ZAlignmentSide;
  targetSide?: TargetSide;
  progress: number;
  selectedPlayerId: string;
  onSelectPlayer: (id: string) => void;
  showGapLabels: boolean;
  showBlockingAngles: boolean;
  chalkboardMode: boolean;
  customOffsets: Record<string, Point>;
  onUpdateCustomOffset: (id: string, offset: Point) => void;
  customArrows: CoachNotation[];
  onAddCustomArrow: (arrow: CoachNotation) => void;
  penMode?: 'freehand' | 'arrow';
  penColor?: string;
  fieldTheme?: 'night_turf' | 'chalkboard' | 'high_contrast';
  onChangeFieldTheme?: (theme: 'night_turf' | 'chalkboard' | 'high_contrast') => void;
  powerPassReceiver?: PowerPassReceiverOption;
  hideDefense?: boolean;
  showPlayerLabels?: boolean;
}

function interpolatePoints(points: Point[], progress: number): Point {
  if (!points || points.length === 0) return { x: 500, y: 390 };
  if (progress <= 0) return points[0];
  if (progress >= 1) return points[points.length - 1];

  const totalSegments = points.length - 1;
  const scaled = progress * totalSegments;
  const segIndex = Math.min(Math.floor(scaled), totalSegments - 1);
  const segT = scaled - segIndex;

  const p0 = points[segIndex];
  const p1 = points[segIndex + 1];
  return {
    x: p0.x + (p1.x - p0.x) * segT,
    y: p0.y + (p1.y - p0.y) * segT,
  };
}

function pointsToSvgPath(points: Point[]): string {
  if (!points || points.length === 0) return '';
  return points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
}

export const TacticalFieldCanvas: React.FC<TacticalFieldCanvasProps> = ({
  play,
  frontId,
  diveBehavior,
  pitchBehavior,
  eleventhMode,
  xMode = 'tight_x',
  zSide = 'right',
  targetSide = 'right',
  progress,
  selectedPlayerId,
  onSelectPlayer,
  showGapLabels,
  showBlockingAngles,
  chalkboardMode,
  customOffsets,
  onUpdateCustomOffset,
  customArrows,
  onAddCustomArrow,
  penMode = 'freehand',
  penColor = '#FACC15',
  fieldTheme = 'night_turf',
  onChangeFieldTheme,
  powerPassReceiver = 'whip',
  hideDefense = false,
  showPlayerLabels = true,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [internalFieldTheme, setInternalFieldTheme] = useState<'night_turf' | 'chalkboard' | 'high_contrast'>(fieldTheme);
  const activeTheme = onChangeFieldTheme ? fieldTheme : internalFieldTheme;
  const handleThemeChange = (newTheme: 'night_turf' | 'chalkboard' | 'high_contrast') => {
    if (onChangeFieldTheme) onChangeFieldTheme(newTheme);
    else setInternalFieldTheme(newTheme);
  };

  const [draggingPlayerId, setDraggingPlayerId] = useState<string | null>(null);
  const [drawingStart, setDrawingStart] = useState<Point | null>(null);
  const [drawingCurrent, setDrawingCurrent] = useState<Point | null>(null);
  const [currentStrokePoints, setCurrentStrokePoints] = useState<Point[] | null>(null);

  const baseOffense = getBaseOffensiveAlignment(eleventhMode, xMode, zSide);
  const frontConfig = DEFENSIVE_FRONTS[frontId];
  const simResult = play.getOffensivePaths(frontId, diveBehavior, pitchBehavior, eleventhMode, xMode, zSide, targetSide);

  const isInsideVeer = play.concept === 'inside_veer' || play.id.includes('inside-veer');
  const isOutsideVeer = play.concept === 'outside_veer' || play.id.includes('outside-veer');
  const isTrap = play.concept === 'trap' || play.id.includes('trap') || play.concept === 'counter' || play.id.includes('counter');
  const isCounter = isTrap;
  const isPower = (play.concept === 'power' || play.id.includes('power')) && !play.id.includes('pass') && play.concept !== 'flood';
  const isPowerPass = play.concept === 'flood' || play.id.includes('power-pass') || play.id.includes('flood');
  const isOptionPlay = isInsideVeer || isOutsideVeer || play.playType === 'Triple Option';

  const isBlankPlay = play.concept === 'blank';
  const shouldShowLabels = !!showPlayerLabels;

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 500, y: 390 };
    const rect = svg.getBoundingClientRect();
    const scaleX = 1000 / rect.width;
    const scaleY = 620 / rect.height;
    return {
      x: Math.max(10, Math.min(990, (e.clientX - rect.left) * scaleX)),
      y: Math.max(10, Math.min(610, (e.clientY - rect.top) * scaleY)),
    };
  };

  const handlePointerDownSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!chalkboardMode || draggingPlayerId) return;
    e.preventDefault();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {}
    const pt = getSvgCoords(e);
    setDrawingStart(pt);
    setDrawingCurrent(pt);
    setCurrentStrokePoints([pt]);
  };

  const handlePointerMoveSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getSvgCoords(e);
    if (draggingPlayerId) {
      const offBase = baseOffense[draggingPlayerId];
      const defNode = frontConfig.players.find((d) => d.id === draggingPlayerId);
      const basePt = offBase || defNode;
      if (basePt) {
        onUpdateCustomOffset(draggingPlayerId, {
          x: Math.round(pt.x - basePt.x),
          y: Math.round(pt.y - basePt.y),
        });
      }
      return;
    }
    if (chalkboardMode && currentStrokePoints) {
      e.preventDefault();
      setDrawingCurrent(pt);
      if (penMode === 'arrow') {
        setCurrentStrokePoints([currentStrokePoints[0], pt]);
      } else {
        const lastPt = currentStrokePoints[currentStrokePoints.length - 1];
        if (Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) >= 2) {
          setCurrentStrokePoints((prev) => (prev ? [...prev, pt] : [pt]));
        }
      }
    }
  };

  const handlePointerUpSvg = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPlayerId) {
      setDraggingPlayerId(null);
      return;
    }
    if (chalkboardMode && currentStrokePoints) {
      try {
        (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
      } catch {}
      if (penMode === 'arrow' && drawingStart && drawingCurrent) {
        const dist = Math.hypot(drawingCurrent.x - drawingStart.x, drawingCurrent.y - drawingStart.y);
        if (dist > 8) {
          onAddCustomArrow({
            id: `arrow-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            type: 'arrow',
            start: drawingStart,
            end: drawingCurrent,
            color: penColor,
            width: 3.5,
          });
        }
      } else if (currentStrokePoints.length >= 2) {
        onAddCustomArrow({
          id: `stroke-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          type: 'freehand',
          points: currentStrokePoints,
          color: penColor,
          width: 3.5,
        });
      }
    }
    setDrawingStart(null);
    setDrawingCurrent(null);
    setCurrentStrokePoints(null);
  };

  const handlePointerCancelSvg = () => {
    setDrawingStart(null);
    setDrawingCurrent(null);
    setCurrentStrokePoints(null);
  };

  // Normalize speed of playart respective to position:
  // RB = 1, QB = .85, Receivers = 1, OL = .75, TE = .9
  const getOffenseSpeedMultiplier = (pid: string): number => {
    if (pid === 'RH' || pid === 'LH' || pid === 'FB' || pid === 'RB') return 1.0;
    if (pid === 'QB') return 0.85;
    if (pid === 'C' || pid === 'LG' || pid === 'RG' || pid === 'LT' || pid === 'RT' || pid.includes('OL')) return 0.75;
    if (pid === 'YTE' || pid === 'TE' || (pid === 'XTE' && xMode === 'tight_x')) return 0.9;
    if (pid === 'W' || pid === 'Z' || pid === 'WR' || (pid === 'XTE' && xMode === 'wide_x')) return 1.0;
    return 1.0;
  };

  // DL = .8, inside lb = .85, DBs and Safeties = 1, outside lb = .9
  const getDefenseSpeedMultiplier = (def: (typeof frontConfig.players)[number]): number => {
    const id = def.id;
    if (
      id === 'NT' ||
      id === 'LDT' ||
      id === 'RDT' ||
      id === 'SDT' ||
      id === 'WDT' ||
      id === 'SNG' ||
      id === 'WNG' ||
      id === 'DT' ||
      id === 'NG' ||
      id === 'LDE' ||
      id === 'RDE' ||
      id === 'SDE' ||
      id === 'WDE' ||
      id === 'DE'
    ) {
      return 0.8;
    }
    if (
      id === 'MLB' ||
      id === 'SILB' ||
      id === 'WILB' ||
      id === 'MIKE' ||
      id === 'WILL' ||
      id === 'ILB'
    ) {
      return 0.85;
    }
    if (
      id === 'SLB' ||
      id === 'WLB' ||
      id === 'SOLB' ||
      id === 'WOLB' ||
      id === 'SAM' ||
      id === 'ROV' ||
      id === 'ROVER' ||
      id === 'OLB'
    ) {
      return 0.9;
    }
    if (
      id === 'LCB' ||
      id === 'RCB' ||
      id === 'FS' ||
      id === 'SS' ||
      id === 'CB' ||
      id === 'DB' ||
      id === 'SAF'
    ) {
      return 1.0;
    }
    return 0.85;
  };

  const currentOffensivePositions: Record<string, Point> = {};
  Object.keys(baseOffense).forEach((pid) => {
    const offset = customOffsets[pid] || { x: 0, y: 0 };
    const pathDef = simResult.paths[pid];
    const speed = getOffenseSpeedMultiplier(pid);
    const playerProgress = Math.min(1, progress * speed);
    if (pathDef && pathDef.points.length > 0) {
      const shiftedPoints = pathDef.points.map((p) => ({
        x: p.x + offset.x,
        y: p.y + offset.y,
      }));
      currentOffensivePositions[pid] = interpolatePoints(shiftedPoints, playerProgress);
    } else {
      currentOffensivePositions[pid] = {
        x: baseOffense[pid].x + offset.x,
        y: baseOffense[pid].y + offset.y,
      };
    }
  });

  const currentDefensivePositions: Record<string, Point> = {};
  if (progress <= 0) {
    frontConfig.players.forEach((def) => {
      currentDefensivePositions[def.id] = { x: def.x, y: def.y };
    });
  } else {
    const playsideGuardId = targetSide === 'left' ? 'LG' : 'RG';
    const playsideTackleId = targetSide === 'left' ? 'LT' : 'RT';
    const backsideTackleId = targetSide === 'left' ? 'RT' : 'LT';
    const pullingGuardId = targetSide === 'left' ? 'RG' : 'LG';

    const centerPos = currentOffensivePositions.C || baseOffense.C;
    const playsideGuardPos = currentOffensivePositions[playsideGuardId] || baseOffense[playsideGuardId];
    const playsideTacklePos = currentOffensivePositions[playsideTackleId] || baseOffense[playsideTackleId];
    const backsideTacklePos = currentOffensivePositions[backsideTackleId] || baseOffense[backsideTackleId];
    const pullingGuardPos = currentOffensivePositions[pullingGuardId] || baseOffense[pullingGuardId];

    const lerpPt = (a: Point, b: Point, k: number): Point => ({
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
    });

    frontConfig.players.forEach((def) => {
      const defSpeed = getDefenseSpeedMultiplier(def);
      const t = Math.min(1, progress * defSpeed);

      const isDL =
        def.id === 'NT' ||
        def.id === 'LDT' ||
        def.id === 'RDT' ||
        def.id === 'SDT' ||
        def.id === 'WDT' ||
        def.id === 'SNG' ||
        def.id === 'WNG' ||
        def.id === 'DT' ||
        def.id === 'NG' ||
        def.id === 'LDE' ||
        def.id === 'RDE' ||
        def.id === 'SDE' ||
        def.id === 'WDE' ||
        def.id === 'DE' ||
        (def.y >= 335 && def.y <= 360);

      const isInsideLB =
        def.id === 'MLB' ||
        def.id === 'SILB' ||
        def.id === 'WILB' ||
        def.id === 'MIKE' ||
        def.id === 'WILL' ||
        def.id === 'ILB';

      const isOutsideLB =
        def.id === 'SLB' ||
        def.id === 'WLB' ||
        def.id === 'SOLB' ||
        def.id === 'WOLB' ||
        def.id === 'SAM' ||
        def.id === 'ROV' ||
        def.id === 'ROVER' ||
        def.id === 'OLB';

      const isActDive = isInsideVeer
        ? (targetSide === 'left' ? !!def.weakDiveKey : !!def.isDiveKey)
        : isOutsideVeer
        ? (targetSide === 'left'
          ? (def.id === 'WDE' || (def.weakPitchKey && isDL))
          : (def.id === 'SDE' || (def.isPitchKey && isDL)))
        : false;

      const isActPitch = !isActDive && (isInsideVeer
        ? (targetSide === 'left' ? (!!def.weakPitchKey && def.id !== 'LCB' && def.id !== 'RCB') : (!!def.isPitchKey && def.id !== 'LCB' && def.id !== 'RCB'))
        : isOutsideVeer
        ? (targetSide === 'left'
          ? ((def.id === 'WOLB' || def.id === 'WLB' || !!def.weakPitchKey) && def.id !== 'LCB' && def.id !== 'RCB' && !isDL)
          : ((def.id === 'SOLB' || def.id === 'SLB' || def.id === 'SS' || !!def.isPitchKey) && def.id !== 'LCB' && def.id !== 'RCB' && !isDL))
        : false);

      // 1. UNBLOCKED OPTION READ KEYS
      if (isActDive) {
        if (diveBehavior === 'crash') {
          const targetX = targetSide === 'left'
            ? (isOutsideVeer ? 426 : 452)
            : (isOutsideVeer ? 574 : 548);
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: targetX, y: 410 }],
            Math.min(1, t * 1.8)
          );
          return;
        } else if (diveBehavior === 'squeeze') {
          const targetX = targetSide === 'left' ? def.x - 14 : def.x + 14;
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: targetX, y: 368 }],
            Math.min(1, t * 1.2)
          );
          return;
        } else {
          const targetX = targetSide === 'left' ? def.x - 16 : def.x + 16;
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: targetX, y: 396 }],
            Math.min(1, t * 1.2)
          );
          return;
        }
      }

      if (isActPitch) {
        if (pitchBehavior === 'commit_qb') {
          const targetX = targetSide === 'left'
            ? (isOutsideVeer ? 350 : 370)
            : (isOutsideVeer ? 650 : 630);
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: targetX, y: 404 }],
            Math.min(1, t * 1.5)
          );
          return;
        } else {
          const targetX = targetSide === 'left'
            ? (isOutsideVeer ? 260 : 285)
            : (isOutsideVeer ? 740 : 715);
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: targetX, y: 376 }],
            Math.min(1, t * 1.3)
          );
          return;
        }
      }

      // 2. DEFENSIVE BACKS
      if (def.id === 'LCB' || def.id === 'RCB') {
        const isLeftCB = def.id === 'LCB';
        const receiverId = isLeftCB
          ? (zSide === 'left' ? 'W' : 'XTE')
          : (zSide === 'left' ? 'XTE' : 'W');

        const recPos = currentOffensivePositions[receiverId] || baseOffense[receiverId];
        const recBase = baseOffense[receiverId];

        if (recPos && recBase) {
          const isSplitWide = isLeftCB
            ? (receiverId === 'XTE' ? xMode === 'wide_x' : true)
            : (receiverId === 'W' ? eleventhMode === 'wide_z' : true);

          if (isPowerPass) {
            const targetX = recPos.x + (isLeftCB ? 8 : -8);
            const targetY = Math.min(def.y, recPos.y - 26);
            currentDefensivePositions[def.id] = {
              x: def.x + (targetX - def.x) * Math.min(1, t * 1.25),
              y: def.y + (targetY - def.y) * Math.min(1, t * 1.25),
            };
            return;
          }

          if (isSplitWide || recBase.y - recPos.y > 25) {
            const leverageOffset = isLeftCB ? -14 : 14;
            const targetCoverX = recPos.x + leverageOffset;
            const targetCoverY = Math.min(def.y, Math.max(160, recPos.y - 20));

            currentDefensivePositions[def.id] = {
              x: def.x + (targetCoverX - def.x) * Math.min(1, t * 1.15),
              y: def.y + (targetCoverY - def.y) * Math.min(1, t * 1.15),
            };
            return;
          }

          const zoneDropY = def.y - 18 * Math.min(1, t * 0.9);
          const zoneApexX = def.x + (isLeftCB ? 12 : -12) * Math.min(1, t * 0.8);
          currentDefensivePositions[def.id] = {
            x: zoneApexX,
            y: zoneDropY,
          };
          return;
        }
      }

      if (def.id === 'FS') {
        const fillX = targetSide === 'left' ? 440 : 560;
        currentDefensivePositions[def.id] = interpolatePoints(
          [{ x: def.x, y: def.y }, { x: def.x, y: def.y + 8 }, { x: fillX, y: 245 }],
          Math.min(1, t * 1.0)
        );
        return;
      }

      if (def.id === 'SS') {
        const fillX = targetSide === 'left' ? 380 : 660;
        currentDefensivePositions[def.id] = interpolatePoints(
          [{ x: def.x, y: def.y }, { x: fillX, y: 255 }],
          Math.min(1, t * 1.0)
        );
        return;
      }

      // 3. POWER PASS (Play-Action Flood)
      if (isPowerPass) {
        if (isDL) {
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: def.x, y: 352 }],
            Math.min(1, t * 1.1)
          );
          return;
        }
        if (isInsideLB || isOutsideLB) {
          const biteX = targetSide === 'left' ? def.x - 10 : def.x + 10;
          currentDefensivePositions[def.id] = interpolatePoints(
            [{ x: def.x, y: def.y }, { x: biteX, y: Math.min(340, def.y + 38) }],
            Math.min(1, t * 1.4)
          );
          return;
        }
      }

      // 4. POWER (34 Power / 23 Power): Guard Kickout, 2-Back Gap Fill & 4-Hole Seam
      if (isPower) {
        const powerRight = targetSide === 'right';
        const dir = powerRight ? 1 : -1;

        const isEdgeDefender = powerRight
          ? (def.id === 'SDE' || !!def.isPitchKey || (isDL && def.x > 620))
          : (def.id === 'WDE' || !!def.weakPitchKey || (isDL && def.x < 380));

        if (isEdgeDefender) {
          const preKickPt: Point = {
            x: def.x - dir * 6,
            y: Math.min(358, def.y + 8),
          };
          const kickedOutPt: Point = {
            x: powerRight
              ? Math.min(725, pullingGuardPos.x + 26)
              : Math.max(275, pullingGuardPos.x - 26),
            y: Math.min(354, Math.max(324, pullingGuardPos.y - 10)),
          };

          if (progress < 0.52) {
            currentDefensivePositions[def.id] = lerpPt(
              { x: def.x, y: def.y },
              preKickPt,
              progress / 0.52
            );
          } else {
            const kickT = Math.min(1, (progress - 0.52) / 0.24);
            currentDefensivePositions[def.id] = lerpPt(preKickPt, kickedOutPt, kickT);
          }
          return;
        }

        const isPlaysideILB = isInsideLB && (powerRight ? def.x >= 500 : def.x <= 500);
        if (isPlaysideILB) {
          const flowPt: Point = {
            x: def.x + dir * 10,
            y: Math.min(354, def.y + 14),
          };
          const sealedPt: Point = {
            x: def.x - dir * 14,
            y: Math.min(348, def.y + 8),
          };

          if (progress < 0.42) {
            currentDefensivePositions[def.id] = lerpPt(
              { x: def.x, y: def.y },
              flowPt,
              progress / 0.42
            );
          } else {
            const sealT = Math.min(1, (progress - 0.42) / 0.25);
            currentDefensivePositions[def.id] = lerpPt(flowPt, sealedPt, sealT);
          }
          return;
        }

        if (isDL) {
          const washX = -dir * 22;
          const washPt: Point = {
            x: def.x + washX,
            y: 352,
          };
          currentDefensivePositions[def.id] = lerpPt(
            { x: def.x, y: def.y },
            washPt,
            Math.min(1, t * 1.3)
          );
          return;
        }
      }

      // 5. TRAP (Mirrored Fake 22 / 31 Veer DE Trap)
      if (isTrap) {
        const trapRight = targetSide === 'right';
        const dir = trapRight ? 1 : -1;

        const isTrapTargetDE = trapRight
          ? (def.id === 'SDE' || !!def.isPitchKey || (isDL && def.x > 620))
          : (def.id === 'WDE' || !!def.weakPitchKey || (isDL && def.x < 380));

        const isOptionFakeDE = trapRight
          ? (def.id === 'WDE' || !!def.weakPitchKey)
          : (def.id === 'SDE' || !!def.isPitchKey);

        if (isTrapTargetDE) {
          const preKickPt: Point = { x: def.x + dir * 8, y: def.y + 14 };
          const kickedOutPt: Point = {
            x: trapRight ? Math.min(715, pullingGuardPos.x + 24) : Math.max(285, pullingGuardPos.x - 24),
            y: Math.min(362, Math.max(320, pullingGuardPos.y - 10)),
          };
          if (progress < 0.35) {
            currentDefensivePositions[def.id] = lerpPt({ x: def.x, y: def.y }, preKickPt, progress / 0.35);
          } else {
            const kickT = Math.min(1, (progress - 0.35) / 0.25);
            currentDefensivePositions[def.id] = lerpPt(preKickPt, kickedOutPt, kickT);
          }
          return;
        }

        if (isOptionFakeDE) {
          const optionReadPt: Point = {
            x: Math.max(260, Math.min(740, def.x + dir * 28)),
            y: Math.min(410, def.y + 42),
          };
          currentDefensivePositions[def.id] = lerpPt({ x: def.x, y: def.y }, optionReadPt, Math.min(1, t * 1.2));
          return;
        }

        const isCenterFrontDefender = def.id === 'NT' || (isDL && Math.abs(def.x - 500) <= 28);
        if (isCenterFrontDefender) {
          const sealedPt: Point = {
            x: centerPos.x - dir * 18,
            y: Math.min(352, centerPos.y - 16),
          };
          currentDefensivePositions[def.id] = lerpPt(
            { x: def.x, y: def.y },
            sealedPt,
            Math.min(1, progress / 0.30)
          );
          return;
        }

        if (isDL) {
          const stayPt: Point = {
            x: def.x + dir * 8 * Math.min(1, t),
            y: Math.min(358, def.y + 10 * Math.min(1, t)),
          };
          currentDefensivePositions[def.id] = stayPt;
          return;
        }

        if (isInsideLB || isOutsideLB) {
          const flowPt: Point = {
            x: def.x + dir * 16 * Math.min(1, t * 1.1),
            y: Math.min(345, def.y + 8 * Math.min(1, t * 1.1)),
          };
          currentDefensivePositions[def.id] = flowPt;
          return;
        }
      }

      // 6. VEER PLAYS
      const engageT = Math.min(1, progress / 0.25);

      if (isDL) {
        const isBackside = targetSide === 'left' ? def.x > 515 : def.x < 485;
        const isCenterDL = def.id === 'NT' || Math.abs(def.x - 500) <= 24;

        if (isCenterDL) {
          const backsideOffset = targetSide === 'left' ? 22 : -22;
          const targetPt = {
            x: centerPos.x + backsideOffset,
            y: Math.min(352, centerPos.y - 16),
          };
          currentDefensivePositions[def.id] = lerpPt({ x: def.x, y: def.y }, targetPt, engageT);
          return;
        }

        if (isBackside) {
          const isBacksideDE = def.id.includes('DE') || Math.abs(def.x - 500) >= 90;
          if (isBacksideDE) {
            const flowDir = targetSide === 'left' ? -1 : 1;
            const squeezeX = flowDir * 14 * Math.min(1, t * 0.9);
            const stepY = 22 * Math.min(1, t * 1.1);
            currentDefensivePositions[def.id] = {
              x: def.x + squeezeX,
              y: Math.min(376, def.y + stepY),
            };
            return;
          }

          const cutoffOffset = targetSide === 'left' ? 22 : -22;
          const targetPt = {
            x: backsideTacklePos.x + cutoffOffset,
            y: Math.min(352, backsideTacklePos.y - 16),
          };
          currentDefensivePositions[def.id] = lerpPt({ x: def.x, y: def.y }, targetPt, engageT);
          return;
        }

        const sealInsideOffset = targetSide === 'left' ? 24 : -24;
        const targetPt = {
          x: playsideGuardPos.x + sealInsideOffset,
          y: Math.min(352, playsideGuardPos.y - 18),
        };
        currentDefensivePositions[def.id] = lerpPt({ x: def.x, y: def.y }, targetPt, engageT);
        return;
      }

      if (isInsideLB) {
        const isPlaysideILB = targetSide === 'left' ? def.x <= 510 : def.x >= 490;
        if (isPlaysideILB) {
          const sealInsideOffset = targetSide === 'left' ? 22 : -22;
          const stepUpPt = {
            x: def.x,
            y: def.y + 16 * Math.min(1, progress / 0.30),
          };
          const sealedPt = {
            x: playsideTacklePos.x + sealInsideOffset,
            y: playsideTacklePos.y - 14,
          };
          const lbEngageT = Math.max(0, Math.min(1, (progress - 0.25) / 0.15));
          currentDefensivePositions[def.id] = lerpPt(stepUpPt, sealedPt, lbEngageT);
          return;
        }

        const flowX = targetSide === 'left' ? -22 : 22;
        currentDefensivePositions[def.id] = interpolatePoints(
          [{ x: def.x, y: def.y }, { x: def.x + flowX * 0.5, y: def.y + 6 }, { x: def.x + flowX, y: def.y + 10 }],
          Math.min(1, t * 1.1)
        );
        return;
      }

      if (isOutsideLB) {
        const flowOutX = targetSide === 'left' ? -12 : 12;
        currentDefensivePositions[def.id] = interpolatePoints(
          [{ x: def.x, y: def.y }, { x: def.x + flowOutX * 0.5, y: def.y + 4 }, { x: def.x + flowOutX, y: def.y + 8 }],
          Math.min(1, t * 1.1)
        );
        return;
      }

      const driftX = targetSide === 'left' ? -8 * t : 8 * t;
      const driftY = 6 * t;
      currentDefensivePositions[def.id] = { x: def.x + driftX, y: Math.min(360, def.y + driftY) };
    });

    // 7. UNIVERSAL MULTI-BODY NON-PENETRATION BOUNDARY SOLVER
    const minDistance = 7;
    frontConfig.players.forEach((def) => {
      const isDefDL = def.id.includes('DT') || def.id.includes('DE') || def.id.includes('NG') || def.id === 'NT' || def.y >= 335;

      const isActDive = isInsideVeer
        ? (targetSide === 'left' ? !!def.weakDiveKey : !!def.isDiveKey)
        : isOutsideVeer
        ? (targetSide === 'left' ? (def.id === 'WDE' || (def.weakPitchKey && def.y >= 335)) : (def.id === 'SDE' || (def.isPitchKey && def.y >= 335)))
        : false;

      const isActPitch = !isActDive && (isInsideVeer
        ? (targetSide === 'left' ? (!!def.weakPitchKey && def.id !== 'LCB' && def.id !== 'RCB') : (!!def.isPitchKey && def.id !== 'LCB' && def.id !== 'RCB'))
        : isOutsideVeer
        ? (targetSide === 'left'
          ? ((def.id === 'WOLB' || def.id === 'WLB' || !!def.weakPitchKey) && def.id !== 'LCB' && def.id !== 'RCB' && !isDefDL)
          : ((def.id === 'SOLB' || def.id === 'SLB' || def.id === 'SS' || !!def.isPitchKey) && def.id !== 'RCB' && def.id !== 'LCB' && !isDefDL))
        : false);

      const diveBackId = isOptionPlay
        ? (targetSide === 'left' ? 'LH' : 'RH')
        : (targetSide === 'left' ? 'RH' : 'LH');
      const pitchBackId = isOptionPlay
        ? (targetSide === 'left' ? 'RH' : 'LH')
        : (targetSide === 'left' ? 'LH' : 'RH');

      Object.entries(currentOffensivePositions).forEach(([offId, offPt]) => {
        if (isActDive) {
          if (diveBehavior === 'crash' && offId === diveBackId) {
            return;
          }
        } else if (isActPitch) {
          if (pitchBehavior === 'commit_qb' && offId === 'QB') {
            return;
          }
          if (pitchBehavior === 'feather_pitch' && offId === pitchBackId) {
            return;
          }
        }

        const dPt = currentDefensivePositions[def.id];
        if (!dPt) return;

        const dx = dPt.x - offPt.x;
        const dy = dPt.y - offPt.y;
        const dist = Math.hypot(dx, dy);

        if (dist < minDistance) {
          const penetration = minDistance - dist;
          const nx = dist > 0.1 ? dx / dist : (targetSide === 'left' ? -1 : 1);
          const ny = dist > 0.1 ? dy / dist : 0;
          currentDefensivePositions[def.id] = {
            x: dPt.x + nx * penetration,
            y: dPt.y + ny * penetration,
          };
        }
      });
    });
  }

  const getAnimatedDefenderPoint = (def: (typeof frontConfig.players)[number]): Point => {
    const rawPos = currentDefensivePositions[def.id] || { x: def.x, y: def.y };
    const offset = customOffsets[def.id];
    if (offset) {
      return {
        x: rawPos.x + offset.x,
        y: rawPos.y + offset.y,
      };
    }
    return rawPos;
  };

  // Compute live football position
  const getFootballPosition = (): Point => {
    if (play.concept === 'blank') {
      return currentOffensivePositions.QB || currentOffensivePositions.C || { x: 500, y: 412 };
    }

    if (progress <= 0.04) {
      const snapT = progress / 0.04;
      return interpolatePoints([currentOffensivePositions.C, currentOffensivePositions.QB], snapT);
    }

    if (isPowerPass) {
      let targetPlayerId = targetSide === 'left' ? 'XTE' : 'YTE';
      let releaseProgress = 0.65;
      let catchProgress = 0.80;
      let loftAmount = 14;

      if (powerPassReceiver === 'arrow') {
        targetPlayerId = targetSide === 'left' ? 'LH' : 'RH';
        releaseProgress = 0.60;
        catchProgress = 0.76;
        loftAmount = 10;
      } else if (powerPassReceiver === 'whip') {
        targetPlayerId = targetSide === 'left' ? 'XTE' : 'YTE';
        releaseProgress = 0.65;
        catchProgress = 0.80;
        loftAmount = 14;
      } else if (powerPassReceiver === 'corner') {
        targetPlayerId = targetSide === 'left' ? 'YTE' : 'XTE';
        releaseProgress = 0.68;
        catchProgress = 0.86;
        loftAmount = 24;
      } else if (powerPassReceiver === 'post') {
        targetPlayerId = 'W';
        releaseProgress = 0.73;
        catchProgress = 0.89;
        loftAmount = 26;
      } else {
        targetPlayerId = targetSide === 'left' ? 'LH' : 'RH';
        releaseProgress = 0.60;
        catchProgress = 0.76;
        loftAmount = 10;
      }

      const qbPos = currentOffensivePositions.QB;
      const receiverPos = currentOffensivePositions[targetPlayerId] || qbPos;

      if (progress < releaseProgress) {
        return qbPos;
      }
      if (progress < catchProgress) {
        const passT = (progress - releaseProgress) / (catchProgress - releaseProgress);
        const basePt = interpolatePoints([qbPos, receiverPos], passT);
        const loft = Math.sin(passT * Math.PI) * loftAmount;
        return { x: basePt.x, y: basePt.y - loft };
      }
      return receiverPos;
    }

    // Power (34 Power / 23 Power):
    // 2-back crosses behind 1 to fill pulling guard's gap; 3-back holds extended pause
    // to let pulling guard reach the edge, meshes with 1 at 0.56-0.62, and hits the 4-hole.
    if (isPower) {
      const runnerId = targetSide === 'left' ? 'RH' : 'LH';
      const qbPos = currentOffensivePositions.QB;
      const runnerPos = currentOffensivePositions[runnerId] || qbPos;

      if (progress < 0.56) {
        return qbPos;
      }
      if (progress <= 0.62) {
        const handoffT = (progress - 0.56) / 0.06;
        return {
          x: qbPos.x + (runnerPos.x - qbPos.x) * handoffT,
          y: qbPos.y + (runnerPos.y - qbPos.y) * handoffT,
        };
      }
      return runnerPos;
    }

    if (isTrap) {
      const primaryRunnerId = targetSide === 'right' ? 'RH' : 'LH';
      const qbPos = currentOffensivePositions.QB;
      const runnerPos = currentOffensivePositions[primaryRunnerId] || qbPos;

      if (progress < 0.50) {
        return qbPos;
      }
      if (progress <= 0.60) {
        const handoffT = (progress - 0.50) / 0.10;
        return {
          x: qbPos.x + (runnerPos.x - qbPos.x) * handoffT,
          y: qbPos.y + (runnerPos.y - qbPos.y) * handoffT,
        };
      }
      return runnerPos;
    }

    const diveBackId = isOptionPlay
      ? (targetSide === 'left' ? 'LH' : 'RH')
      : (targetSide === 'left' ? 'RH' : 'LH');
    const pitchBackId = isOptionPlay
      ? (targetSide === 'left' ? 'RH' : 'LH')
      : (targetSide === 'left' ? 'LH' : 'RH');

    const qbPos = currentOffensivePositions.QB;
    const divePos = currentOffensivePositions[diveBackId] || qbPos;

    if (progress < 0.12) {
      return qbPos;
    }

    if (progress <= 0.26) {
      if (simResult.ballCarrierSequence.diveGive) {
        const meshT = (progress - 0.12) / 0.14;
        return {
          x: qbPos.x + (divePos.x - qbPos.x) * meshT,
          y: qbPos.y + (divePos.y - qbPos.y) * meshT,
        };
      }
      return qbPos;
    }

    if (simResult.ballCarrierSequence.diveGive) {
      return divePos;
    }

    if (simResult.ballCarrierSequence.pitchTriggered) {
      if (progress < 0.54) {
        return qbPos;
      }
      const pitchBackPos = currentOffensivePositions[pitchBackId] || qbPos;
      if (progress < 0.64) {
        const pitchFlightT = (progress - 0.54) / 0.10;
        return {
          x: qbPos.x + (pitchBackPos.x - qbPos.x) * pitchFlightT,
          y: qbPos.y + (pitchBackPos.y - qbPos.y) * pitchFlightT,
        };
      }
      return pitchBackPos;
    }

    return qbPos;
  };

  const ballPos = getFootballPosition();

  const gapMarkers = [
    { label: 'D-Gap', x: 332 },
    { label: 'C-Gap', x: 380 },
    { label: 'B-Gap', x: 428 },
    { label: 'A-Gap', x: 476 },
    { label: 'A-Gap', x: 524 },
    { label: 'B-Gap', x: 572 },
    { label: 'C-Gap', x: 620 },
    { label: 'D-Gap', x: 668 },
  ];

  const themeBg = activeTheme === 'chalkboard' ? '#03070A' : activeTheme === 'high_contrast' ? '#05090D' : '#060D12';
  const stripeA = activeTheme === 'chalkboard' ? '#03070A' : activeTheme === 'high_contrast' ? '#060A0E' : '#060E13';
  const stripeB = activeTheme === 'chalkboard' ? '#060B10' : activeTheme === 'high_contrast' ? '#0B1218' : '#09161F';
  const losStroke = activeTheme === 'chalkboard' ? '#2DD4BF' : activeTheme === 'high_contrast' ? '#00F5D4' : '#14B8A6';
  const yardLineColor = activeTheme === 'chalkboard' ? '#CBD5E1' : activeTheme === 'high_contrast' ? '#F8FAFC' : '#94A3B8';
  const yardLineOpacity = activeTheme === 'chalkboard' ? 0.35 : activeTheme === 'high_contrast' ? 0.45 : 0.22;

  return (
    <div
      style={{ backgroundColor: themeBg }}
      className="relative w-full rounded-2xl border border-[#162A33] overflow-hidden select-none shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#050B0E]/95 border-b border-[#162A33] text-xs">
        <div className="flex items-center gap-3 text-slate-300">
          <span className="font-bold text-white tracking-wide font-mono">{play.code}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            {isBlankPlay
              ? 'Blank Whiteboard Formation (Drag Offense & Defense · Draw with Coach Pen)'
              : `Formation: Split Back (${xMode === 'wide_x' ? 'Wide X' : 'Tight X'} / ${eleventhMode === 'wide_z' ? 'Wide Z' : 'Wing Z'})`}
          </span>
          {!hideDefense && !isBlankPlay && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-amber-400 font-semibold">{frontConfig.shortLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-[#091217] border border-teal-500/30 rounded-lg text-[11px] font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-teal-300 font-bold">Night Turf</span>
          </div>

          {!isBlankPlay && (
            <div className="flex items-center gap-2 font-mono-tabular pl-2 border-l border-[#162A33]">
              <span className="text-teal-400 font-bold">{simResult.ballCarrierSequence.outcomeLabel}</span>
              {simResult.ballCarrierSequence.expectedYards && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-emerald-400 font-semibold">{simResult.ballCarrierSequence.expectedYards}</span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 1000 620"
        style={{
          backgroundColor: themeBg,
          touchAction: chalkboardMode ? 'none' : 'auto',
          cursor: chalkboardMode ? 'crosshair' : 'default',
        }}
        className="w-full h-auto block"
        onPointerDown={handlePointerDownSvg}
        onPointerMove={handlePointerMoveSvg}
        onPointerUp={handlePointerUpSvg}
        onPointerCancel={handlePointerCancelSvg}
        onPointerLeave={handlePointerCancelSvg}
      >
        <defs>
          <marker id="arrow-dive" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#F59E0B" />
          </marker>
          <marker id="arrow-qb" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#38BDF8" />
          </marker>
          <marker id="arrow-pitch" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#14B8A6" />
          </marker>
          <marker id="arrow-pass" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#A855F7" />
          </marker>
          <marker id="arrow-custom" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#2DD4BF" />
          </marker>
          <marker id="arrow-FACC15" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#FACC15" />
          </marker>
          <marker id="arrow-2DD4BF" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#2DD4BF" />
          </marker>
          <marker id="arrow-F87171" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#F87171" />
          </marker>
          <marker id="arrow-FFFFFF" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#FFFFFF" />
          </marker>
          <marker id="block-tee" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <line x1="5" y1="0" x2="5" y2="10" stroke="#CBD5E1" strokeWidth="3" />
          </marker>
          <marker id="block-kickout" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <line x1="5" y1="0" x2="5" y2="10" stroke="#FFFFFF" strokeWidth="3.4" />
          </marker>
        </defs>

        <rect x="0" y="0" width="1000" height="620" fill={themeBg} />

        {[0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600].map((yVal, i) => (
          <rect
            key={`band-${yVal}`}
            x="0"
            y={yVal}
            width="1000"
            height="60"
            fill={i % 2 === 0 ? stripeA : stripeB}
          />
        ))}

        {[90, 150, 210, 270, 330, 390, 450, 510, 570].map((yVal, i) => (
          <g key={yVal}>
            <line
              x1="40"
              y1={yVal}
              x2="960"
              y2={yVal}
              stroke={yVal === 390 ? losStroke : yardLineColor}
              strokeOpacity={yVal === 390 ? 0.95 : yardLineOpacity}
              strokeWidth={yVal === 390 ? 2.8 : 1.2}
              strokeDasharray={yVal === 390 ? '8 6' : undefined}
            />
            <line x1="330" y1={yVal - 6} x2="330" y2={yVal + 6} stroke={yardLineColor} strokeOpacity={0.35} strokeWidth="1.8" />
            <line x1="670" y1={yVal - 6} x2="670" y2={yVal + 6} stroke={yardLineColor} strokeOpacity={0.35} strokeWidth="1.8" />
            {i % 2 === 1 && yVal !== 390 && (
              <>
                <text x="68" y={yVal + 5} fill="#FFFFFF" fillOpacity="0.25" fontSize="16" fontWeight="700" className="font-display">
                  {yVal < 390 ? `+${Math.round((390 - yVal) / 12)} YDS` : `-${Math.round((yVal - 390) / 12)} YDS`}
                </text>
                <text x="885" y={yVal + 5} fill="#FFFFFF" fillOpacity="0.25" fontSize="16" fontWeight="700" className="font-display">
                  {yVal < 390 ? `+${Math.round((390 - yVal) / 12)} YDS` : `-${Math.round((yVal - 390) / 12)} YDS`}
                </text>
              </>
            )}
          </g>
        ))}

        {showGapLabels && shouldShowLabels && !isBlankPlay && (
          <g>
            {gapMarkers.map((g, idx) => (
              <g key={`${g.label}-${idx}`} transform={`translate(${g.x}, 372)`}>
                <rect x="-20" y="-11" width="40" height="15" rx="3" fill="#060D11" fillOpacity="0.85" stroke="#162A33" strokeWidth="0.8" />
                <text x="0" y="0" textAnchor="middle" fill="#5EEAD4" fontSize="9.5" fontWeight="600" className="font-mono-tabular">
                  {g.label}
                </text>
              </g>
            ))}
            <line x1="295" y1="390" x2="295" y2="496" stroke="#14B8A6" strokeOpacity="0.4" strokeWidth="1" strokeDasharray="3 3" />
          </g>
        )}

        {showBlockingAngles &&
          Object.entries(simResult.paths).map(([pid, pathObj]) => {
            const offset = customOffsets[pid] || { x: 0, y: 0 };
            const shiftedPts = pathObj.points.map((p) => ({
              x: p.x + offset.x,
              y: p.y + offset.y,
            }));
            const d = pointsToSvgPath(shiftedPts);

            let stroke = '#94A3B8';
            let strokeWidth = 2.2;
            let dashArray: string | undefined = undefined;
            let markerEnd = 'url(#block-tee)';

            if (pathObj.role === 'dive') {
              stroke = '#F59E0B';
              strokeWidth = 3.6;
              markerEnd = 'url(#arrow-dive)';
            } else if (pathObj.role === 'qb') {
              stroke = '#38BDF8';
              strokeWidth = 3.4;
              markerEnd = 'url(#arrow-qb)';
            } else if (pathObj.role === 'pitch') {
              stroke = '#14B8A6';
              strokeWidth = 3.2;
              dashArray = '7 4';
              markerEnd = 'url(#arrow-pitch)';
            } else if (pathObj.role === 'route_pass') {
              stroke = '#A855F7';
              strokeWidth = 3.4;
              markerEnd = 'url(#arrow-pass)';
            } else if (pathObj.role === 'fake') {
              stroke = '#F59E0B';
              strokeWidth = 2.4;
              dashArray = '4 4';
              markerEnd = 'url(#arrow-dive)';
            } else if (pathObj.role === 'block_pull') {
              stroke = '#FFFFFF';
              strokeWidth = 3.2;
              dashArray = '5 3';
              markerEnd = 'url(#block-kickout)';
            }

            const isSelected = selectedPlayerId === pid;

            return (
              <g key={`path-${pid}`} opacity={selectedPlayerId && !isSelected ? 0.55 : 0.95}>
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? strokeWidth + 1.5 : strokeWidth}
                  strokeDasharray={dashArray}
                  markerEnd={markerEnd}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

        {(isInsideVeer || isOutsideVeer || play.playType === 'Triple Option') && (
          <g opacity="0.85">
            {(() => {
              const qbPt = currentOffensivePositions.QB;
              const pitchBackId = targetSide === 'left' ? 'RH' : 'LH';
              const pbPt = currentOffensivePositions[pitchBackId];
              if (!qbPt || !pbPt) return null;
              return (
                <line
                  x1={qbPt.x}
                  y1={qbPt.y}
                  x2={pbPt.x}
                  y2={pbPt.y}
                  stroke="#14B8A6"
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                />
              );
            })()}
          </g>
        )}

        <g id="offense-coach-chalk-layer" style={{ pointerEvents: 'none' }}>
          {customArrows.map((item) => {
            if (item.type === 'freehand' && item.points && item.points.length >= 2) {
              return (
                <path
                  key={item.id}
                  d={pointsToSvgPath(item.points)}
                  fill="none"
                  stroke={item.color || '#FACC15'}
                  strokeWidth={item.width || 3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            }
            const start = item.start || (item.points ? item.points[0] : null);
            const end = item.end || (item.points ? item.points[item.points.length - 1] : null);
            if (!start || !end) return null;
            const markerColor = (item.color || '#2DD4BF').replace('#', '');
            const markerId = `arrow-${markerColor}`;
            return (
              <g key={item.id}>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={item.color || '#2DD4BF'}
                  strokeWidth={item.width || 3.2}
                  strokeLinecap="round"
                  markerEnd={`url(#${markerId})`}
                />
                <circle cx={start.x} cy={start.y} r={item.width ? item.width - 0.5 : 2.5} fill={item.color || '#2DD4BF'} />
              </g>
            );
          })}

          {currentStrokePoints && currentStrokePoints.length >= 1 && (
            penMode === 'arrow' && drawingStart && drawingCurrent ? (
              <g>
                <line
                  x1={drawingStart.x}
                  y1={drawingStart.y}
                  x2={drawingCurrent.x}
                  y2={drawingCurrent.y}
                  stroke={penColor || '#FACC15'}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  markerEnd={`url(#arrow-${(penColor || '#FACC15').replace('#', '')})`}
                />
                <circle cx={drawingStart.x} cy={drawingStart.y} r={3} fill={penColor || '#FACC15'} />
              </g>
            ) : (
              <path
                d={pointsToSvgPath(currentStrokePoints)}
                fill="none"
                stroke={penColor || '#FACC15'}
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          )}
        </g>

        {!hideDefense &&
          frontConfig.players.map((def) => {
            const pos = getAnimatedDefenderPoint(def);
            const isSelected = selectedPlayerId === def.id;

            const isInsideVeerDive = isInsideVeer && (targetSide === 'left' ? !!def.weakDiveKey : !!def.isDiveKey);
            const isInsideVeerPitch = isInsideVeer && (targetSide === 'left' ? (!!def.weakPitchKey && def.id !== 'LCB' && def.id !== 'RCB') : (!!def.isPitchKey && def.id !== 'LCB' && def.id !== 'RCB'));
            const isOutsideVeerDive = isOutsideVeer && (targetSide === 'left' ? (!!def.weakPitchKey || def.id === 'WDE') : (!!def.isPitchKey || def.id === 'SDE'));
            const isOutsideVeerPitch = isOutsideVeer && (targetSide === 'left' ? ((def.id === 'WOLB' || def.id === 'WLB' || !!def.weakPitchKey) && def.id !== 'LCB' && def.id !== 'RCB') : ((def.id === 'SOLB' || def.id === 'SLB' || def.id === 'SS' || !!def.isPitchKey) && def.id !== 'RCB' && def.id !== 'LCB'));
            const isTrapKickout = isTrap && (targetSide === 'right' ? (def.id === 'SDE' || !!def.isPitchKey) : (def.id === 'WDE' || !!def.weakPitchKey));
            const isPowerKickout = isPower && (targetSide === 'left' ? (def.id === 'WDE' || !!def.weakPitchKey) : (def.id === 'SDE' || !!def.isPitchKey));
            const isPowerPlaysideKey = isPower && (targetSide === 'left' ? (def.id === 'MLB' || def.id === 'WLB') : (def.id === 'MLB' || def.id === 'SILB'));

            const hasRedKey = isInsideVeerDive || isOutsideVeerDive || isPowerKickout || isTrapKickout;
            const hasTealKey = isInsideVeerPitch || isOutsideVeerPitch || isPowerPlaysideKey;

            return (
              <g
                key={def.id}
                transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  if (chalkboardMode || isBlankPlay) {
                    e.stopPropagation();
                    try {
                      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                    } catch {}
                    setDraggingPlayerId(def.id);
                  }
                }}
                onMouseDown={(e) => {
                  if (chalkboardMode || isBlankPlay) {
                    e.stopPropagation();
                    setDraggingPlayerId(def.id);
                  }
                }}
                onTouchStart={(e) => {
                  if (chalkboardMode || isBlankPlay) {
                    e.stopPropagation();
                    setDraggingPlayerId(def.id);
                  }
                }}
                onPointerUp={(e) => {
                  if (draggingPlayerId) {
                    try {
                      (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
                    } catch {}
                    setDraggingPlayerId(null);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPlayer(def.id);
                }}
              >
                {(isSelected || draggingPlayerId === def.id) && (
                  <polygon
                    points="0,-16 16,0 0,16 -16,0"
                    fill="none"
                    stroke="#2DD4BF"
                    strokeWidth="2"
                    strokeDasharray={draggingPlayerId === def.id ? '3 2' : undefined}
                  />
                )}

                {hasRedKey && !isBlankPlay && (
                  <circle r="17.6" fill="#EF4444" fillOpacity="0.18" stroke="#EF4444" strokeWidth="1.2" strokeDasharray="3 2" />
                )}
                {hasTealKey && !isBlankPlay && (
                  <circle r="17.6" fill="#14B8A6" fillOpacity="0.18" stroke="#14B8A6" strokeWidth="1.2" strokeDasharray="3 2" />
                )}

                <polygon
                  points="0,-12 12,0 0,12 -12,0"
                  fill={hasRedKey ? '#DC2626' : hasTealKey ? '#0D9488' : '#0B171E'}
                  stroke={isSelected ? '#FFFFFF' : hasRedKey ? '#FCA5A5' : hasTealKey ? '#5EEAD4' : '#334D5C'}
                  strokeWidth={isSelected ? 2.4 : 1.6}
                />

                {shouldShowLabels && (
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="8"
                    fontWeight="700"
                    className="font-mono-tabular pointer-events-none"
                  >
                    {def.label}
                  </text>
                )}
              </g>
            );
          })}

        {Object.entries(baseOffense).map(([pid, meta]) => {
          const pos = currentOffensivePositions[pid] || { x: meta.x, y: meta.y };
          const isSelected = selectedPlayerId === pid;
          const isFinalCarrier = simResult.ballCarrierSequence.finalCarrier === pid;

          let fill = '#0A1318';
          let stroke = '#94A3B8';

          if (pid === 'QB') {
            fill = '#0F766E';
            stroke = '#5EEAD4';
          } else if (pid === 'LH' || pid === 'RH') {
            fill = isFinalCarrier ? '#0D9488' : '#042F2E';
            stroke = isFinalCarrier ? '#99F6E4' : '#2DD4BF';
            if (isPowerPass && isFinalCarrier) {
              fill = '#581C87';
              stroke = '#E9D5FF';
            }
          } else if (meta.group === 'TE' || meta.group === 'WR') {
            fill = isPowerPass && isFinalCarrier ? '#581C87' : '#08252B';
            stroke = isPowerPass && isFinalCarrier ? '#E9D5FF' : '#5EEAD4';
          }

          const isPullingGuard = isPower
            ? (targetSide === 'left' ? pid === 'RG' : pid === 'LG')
            : isCounter
            ? (targetSide === 'right' ? pid === 'LG' : pid === 'RG')
            : false;

          if (isPullingGuard) {
            fill = '#115E59';
            stroke = '#A7F3D0';
          }

          return (
            <g
              key={pid}
              transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
              className="cursor-pointer"
              onPointerDown={(e) => {
                if (chalkboardMode || isBlankPlay) {
                  e.stopPropagation();
                  try {
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                  } catch {}
                  setDraggingPlayerId(pid);
                }
              }}
              onMouseDown={(e) => {
                if (chalkboardMode || isBlankPlay) {
                  e.stopPropagation();
                  setDraggingPlayerId(pid);
                }
              }}
              onTouchStart={(e) => {
                if (chalkboardMode || isBlankPlay) {
                  e.stopPropagation();
                  setDraggingPlayerId(pid);
                }
              }}
              onPointerUp={(e) => {
                if (draggingPlayerId) {
                  try {
                    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
                  } catch {}
                  setDraggingPlayerId(null);
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPlayer(pid);
              }}
            >
              {(isSelected || draggingPlayerId === pid) && (
                <circle
                  r={draggingPlayerId === pid ? 19.2 : 17.6}
                  fill="none"
                  stroke="#2DD4BF"
                  strokeWidth="2"
                  strokeDasharray={draggingPlayerId === pid ? '3 2' : undefined}
                />
              )}

              {isPowerPass && (
                <>
                  {(targetSide === 'left' ? pid === 'LH' : pid === 'RH') && (
                    <circle
                      r={isFinalCarrier ? 20.8 : 17.6}
                      fill="#14B8A6"
                      fillOpacity={isFinalCarrier ? 0.35 : 0.15}
                      stroke={isFinalCarrier ? '#5EEAD4' : '#14B8A6'}
                      strokeWidth={isFinalCarrier ? 2 : 1.2}
                      strokeDasharray={isFinalCarrier ? '4 2' : '3 1.5'}
                    />
                  )}

                  {(targetSide === 'left' ? pid === 'XTE' : pid === 'YTE') && (
                    <circle
                      r={isFinalCarrier ? 20.8 : 17.6}
                      fill="#A855F7"
                      fillOpacity={isFinalCarrier ? 0.35 : 0.15}
                      stroke={isFinalCarrier ? '#E9D5FF' : '#A855F7'}
                      strokeWidth={isFinalCarrier ? 2 : 1.2}
                      strokeDasharray={isFinalCarrier ? '4 2' : '3 1.5'}
                    />
                  )}

                  {(targetSide === 'left' ? pid === 'YTE' : pid === 'XTE') && (
                    <circle
                      r={isFinalCarrier ? 20.8 : 17.6}
                      fill="#F59E0B"
                      fillOpacity={isFinalCarrier ? 0.35 : 0.15}
                      stroke={isFinalCarrier ? '#FDE68A' : '#F59E0B'}
                      strokeWidth={isFinalCarrier ? 2 : 1.2}
                      strokeDasharray={isFinalCarrier ? '4 2' : '3 1.5'}
                    />
                  )}

                  {pid === 'W' && (
                    <circle
                      r={isFinalCarrier ? 20.8 : 17.6}
                      fill="#F43F5E"
                      fillOpacity={isFinalCarrier ? 0.35 : 0.15}
                      stroke={isFinalCarrier ? '#FECDD3' : '#F43F5E'}
                      strokeWidth={isFinalCarrier ? 2 : 1.2}
                      strokeDasharray={isFinalCarrier ? '4 2' : '3 1.5'}
                    />
                  )}
                </>
              )}

              {meta.group === 'OL' ? (
                <rect
                  x="-12"
                  y="-10.4"
                  width="24"
                  height="20.8"
                  rx="4"
                  fill={fill}
                  stroke={isSelected ? '#2DD4BF' : stroke}
                  strokeWidth={isSelected ? 2.4 : 1.6}
                />
              ) : (
                <circle
                  r="12.8"
                  fill={fill}
                  stroke={isSelected ? '#2DD4BF' : stroke}
                  strokeWidth={isSelected ? 2.4 : 1.6}
                />
              )}

              {shouldShowLabels && (
                <text
                  x="0"
                  y="3.2"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="8.4"
                  fontWeight="700"
                  className="font-mono-tabular pointer-events-none"
                >
                  {meta.label}
                </text>
              )}
            </g>
          );
        })}

        <g transform={`translate(${ballPos.x.toFixed(1)}, ${(ballPos.y - 11).toFixed(1)})`}>
          <ellipse rx="6.8" ry="4.4" fill="#B45309" stroke="#FEF3C7" strokeWidth="1.2" transform="rotate(-20)" />
          <line x1="-3.2" y1="-0.8" x2="3.2" y2="0.8" stroke="#FEF3C7" strokeWidth="1" />
        </g>
      </svg>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 bg-[#060D11] border-t border-[#162A33] text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          {isTrap ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F59E0B] inline-block" /> {targetSide === 'right' ? '2-Back (RH)' : '3-Back (LH)'} Timing Step & 0-Hole Cut
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#FBBF24] inline-block" /> Center Seal & Mirrored Veer Fake
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#FFFFFF] inline-block" /> {targetSide === 'right' ? 'LG' : 'RG'} Pull & Trap Kickout
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#DC2626] inline-block" /> Trap Kickout Target DE
              </span>
            </>
          ) : isPower ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F59E0B] inline-block" /> {targetSide === 'left' ? 'RH' : 'LH'} Pause & 4-Hole Power
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#FFFFFF] inline-block" /> {targetSide === 'left' ? 'RG' : 'LG'} Pull & Edge Kickout
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#94A3B8] inline-block" /> {targetSide === 'left' ? 'LH' : 'RH'} Cross & Fill Guard Gap
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#DC2626] inline-block" /> Kickout Target
              </span>
            </>
          ) : isPowerPass ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#14B8A6] inline-block" /> 1) 2-Back Arrow (Flat)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#A855F7] inline-block" /> 2) Y 7-10 Yd Dig
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" /> 3) X Post-Corner (or Vert)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F43F5E] inline-block" /> 4) Z Deep Post
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F59E0B] inline-block" /> 6-Hole Fake (3-Back)
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F59E0B] inline-block" /> {isOutsideVeer ? 'B-Gap Dive Track' : 'A-Gap Dive Track'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" /> QB Option Path
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#14B8A6] inline-block" /> 5x2 Pitch Track
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#DC2626] inline-block" /> #1 Dive Key
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#0D9488] inline-block" /> #2 Pitch Key
              </span>
            </>
          )}
        </div>
        <p className="text-slate-300 font-medium">
          <span className="text-teal-400 font-semibold">Execution Analysis:</span> {simResult.ballCarrierSequence.coachingExplanation}
        </p>
      </div>
    </div>
  );
};