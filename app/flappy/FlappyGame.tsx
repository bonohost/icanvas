'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import styles from './flappy.module.css';

interface BarrierPairElements {
  pair: HTMLDivElement;
  topBarrier: HTMLDivElement;
  topBody: HTMLDivElement;
  bottomBarrier: HTMLDivElement;
  bottomBody: HTMLDivElement;
}

interface BarrierPairState {
  x: number;
  elements: BarrierPairElements;
}

interface OpeningHeights {
  top: number;
  bottom: number;
}

const DEFAULT_GAP = 300;
const BARRIER_SPACING = 500;
const SCROLL_SPEED = 3;
const TICK_MS = 20;
const POINTER_FLAP_MS = 180;
const RESTART_DELAY_MS = 3000;
const BARRIER_WIDTH = 130;

function calculateOpening(areaHeight: number, gap: number): OpeningHeights {
  const available = Math.max(0, areaHeight - gap);
  const top = Math.random() * available;
  const bottom = available - top;
  return { top, bottom };
}

function areElementsOverlapping(elementA: HTMLElement, elementB: HTMLElement): boolean {
  const a = elementA.getBoundingClientRect();
  const b = elementB.getBoundingClientRect();

  const horizontal = a.left + a.width >= b.left && b.left + b.width >= a.left;
  const vertical = a.top + a.height >= b.top && b.top + b.height >= a.top;

  return horizontal && vertical;
}

function getRequiredPairCount(areaWidth: number): number {
  return Math.max(4, Math.ceil((areaWidth + DEFAULT_GAP) / BARRIER_SPACING) + 1);
}

function collectBarrierElements(areaEl: HTMLElement): BarrierPairElements[] {
  const pairNodes = Array.from(areaEl.querySelectorAll<HTMLDivElement>('[data-flappy-pair]'));
  const collected: BarrierPairElements[] = [];

  for (const pair of pairNodes) {
    const topBarrier = pair.querySelector<HTMLDivElement>('[data-flappy-top-barrier]');
    const topBody = pair.querySelector<HTMLDivElement>('[data-flappy-top-body]');
    const bottomBarrier = pair.querySelector<HTMLDivElement>('[data-flappy-bottom-barrier]');
    const bottomBody = pair.querySelector<HTMLDivElement>('[data-flappy-bottom-body]');

    if (topBarrier && topBody && bottomBarrier && bottomBody) {
      collected.push({ pair, topBarrier, topBody, bottomBarrier, bottomBody });
    }
  }

  return collected;
}

export default function FlappyGame() {
  const areaRef = useRef<HTMLElement | null>(null);
  const birdRef = useRef<HTMLImageElement | null>(null);

  const [score, setScore] = useState<number>(0);
  const [pairCount, setPairCount] = useState<number>(4);
  const [hasStarted, setHasStarted] = useState<boolean>(false);

  useEffect(() => {
    const areaEl = areaRef.current;
    if (!areaEl) return;

    const syncPairCount = () => {
      const required = getRequiredPairCount(areaEl.clientWidth);
      setPairCount((prev) => (prev === required ? prev : required));
    };

    syncPairCount();
    window.addEventListener('resize', syncPairCount);
    return () => window.removeEventListener('resize', syncPairCount);
  }, []);

  useEffect(() => {
    const areaEl = areaRef.current;
    const birdEl = birdRef.current;
    if (!areaEl || !birdEl) return;

    const pairElements = collectBarrierElements(areaEl);
    if (pairElements.length === 0) return;

    let tickTimer: number | null = null;
    let restartTimer: number | null = null;
    let pointerFlapTimer: number | null = null;

    let isFlying = false;
    let isPointerMode = false;
    let currentScore = 0;
    let birdY = 0;
    let areaHeight = areaEl.clientHeight;
    let areaWidth = areaEl.clientWidth;
    let effectiveGap = DEFAULT_GAP;
    let pairs: BarrierPairState[] = [];

    const setPairOpening = (pairState: BarrierPairState) => {
      const { top, bottom } = calculateOpening(areaHeight, effectiveGap);
      pairState.elements.topBody.style.height = `${top}px`;
      pairState.elements.bottomBody.style.height = `${bottom}px`;
    };

    const setPairX = (pairState: BarrierPairState, x: number) => {
      pairState.x = x;
      pairState.elements.pair.style.left = `${x}px`;
    };

    const setBirdY = (y: number) => {
      birdY = y;
      birdEl.style.bottom = `${y}px`;
    };

    const stopLoop = () => {
      if (tickTimer !== null) {
        window.clearInterval(tickTimer);
        tickTimer = null;
      }
    };

    const prepareBoard = () => {
      stopLoop();

      areaHeight = areaEl.clientHeight;
      areaWidth = areaEl.clientWidth;
      effectiveGap = areaHeight < 420 ? Math.max(160, areaHeight * 0.45) : DEFAULT_GAP;

      currentScore = 0;
      setScore(0);
      isFlying = false;
      setBirdY(areaHeight / 2);

      pairs = pairElements.map((elements, index) => ({
        x: areaWidth + index * BARRIER_SPACING,
        elements,
      }));

      for (const pairState of pairs) {
        setPairOpening(pairState);
        setPairX(pairState, pairState.x);
      }
    };

    const initAndStart = () => {
      prepareBoard();

      tickTimer = window.setInterval(() => {
        const midpoint = areaWidth / 2 - BARRIER_WIDTH;

        for (const pairState of pairs) {
          const nextX = pairState.x - SCROLL_SPEED;
          setPairX(pairState, nextX);

          const pairWidth = pairState.elements.pair.clientWidth || BARRIER_WIDTH;
          const recycleThreshold = pairWidth - effectiveGap;

          if (nextX < recycleThreshold) {
            setPairX(pairState, nextX + BARRIER_SPACING * pairs.length);
            setPairOpening(pairState);
          }

          const crossedMidpoint = nextX + SCROLL_SPEED >= midpoint && nextX < midpoint;
          if (crossedMidpoint) {
            currentScore += 1;
            setScore(currentScore);
          }
        }

        const stepY = !isPointerMode ? (isFlying ? 9 : -4) : isFlying ? 7 : -3;
        const maxBirdY = Math.max(0, areaHeight - birdEl.clientHeight);
        const nextBirdY = Math.min(maxBirdY, Math.max(0, birdY + stepY));
        setBirdY(nextBirdY);

        const collided = pairs.some(
          ({ elements }) =>
            areElementsOverlapping(birdEl, elements.topBarrier) ||
            areElementsOverlapping(birdEl, elements.bottomBarrier)
        );

        if (collided) {
          stopLoop();
          if (restartTimer !== null) {
            window.clearTimeout(restartTimer);
          }
          restartTimer = window.setTimeout(() => {
            restartTimer = null;
            initAndStart();
          }, RESTART_DELAY_MS);
        }
      }, TICK_MS);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' || event.code === 'ArrowUp') {
        event.preventDefault();
        isFlying = true;
        isPointerMode = false;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space' || event.code === 'ArrowUp') {
        isFlying = false;
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      event.preventDefault();
      isFlying = true;
      if (pointerFlapTimer !== null) {
        window.clearTimeout(pointerFlapTimer);
      }
      pointerFlapTimer = window.setTimeout(() => {
        isPointerMode = true;
        isFlying = false;
        pointerFlapTimer = null;
      }, POINTER_FLAP_MS);
    };

    const handleResize = () => {
      areaHeight = areaEl.clientHeight;
      areaWidth = areaEl.clientWidth;
      effectiveGap = areaHeight < 420 ? Math.max(160, areaHeight * 0.45) : DEFAULT_GAP;
    };

    if (!hasStarted) {
      prepareBoard();
      window.addEventListener('resize', prepareBoard);
      return () => {
        stopLoop();
        window.removeEventListener('resize', prepareBoard);
      };
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);
    areaEl.addEventListener('pointerdown', handlePointerDown);

    initAndStart();

    return () => {
      stopLoop();
      if (restartTimer !== null) window.clearTimeout(restartTimer);
      if (pointerFlapTimer !== null) window.clearTimeout(pointerFlapTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      areaEl.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [pairCount, hasStarted]);

  return (
    <div className={styles.conteudo}>
      <div className={styles.mkt}>
        <Image
          src="/flappy/fgame.png"
          alt=""
          width={200}
          height={111}
          unoptimized
        />
      </div>

      <main ref={areaRef} className={styles.gameArea}>
        <span className={styles.progresso}>{score}</span>

        <Image
          ref={birdRef}
          className={styles.passaro}
          src="/flappy/imagens/passaro.png"
          alt="Pássaro"
          width={40}
          height={29}
          priority
          unoptimized
          draggable={false}
        />

        {Array.from({ length: pairCount }, (_, index) => (
          <div key={index} className={styles.parDeBarreiras} data-flappy-pair={index}>
            <div className={styles.barreira} data-flappy-top-barrier>
              <div className={styles.corpo} data-flappy-top-body />
              <div className={styles.borda} />
            </div>

            <div className={styles.barreira} data-flappy-bottom-barrier>
              <div className={styles.borda} />
              <div className={styles.corpo} data-flappy-bottom-body />
            </div>
          </div>
        ))}

        {!hasStarted && (
          <div
            className={styles.modalOverlay}
            role="dialog"
            aria-modal="true"
            aria-labelledby="flappy-modal-title"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className={styles.modalCard}>
              <div className={styles.modalHeader}>
                <Image
                  src="/flappy/imagens/passaro.png"
                  alt="Pássaro"
                  width={54}
                  height={39}
                  unoptimized
                />
                <h1 id="flappy-modal-title" className={styles.modalTitle}>
                  Flappy Bird
                </h1>
              </div>

              <p className={styles.modalDescription}>
                Desvie dos canos e marque o máximo de pontos sem bater!
              </p>

              <div className={styles.controlsList}>
                <div className={styles.controlItem}>
                  <span className={styles.controlBadge}>Mouse / Toque</span>
                  <span>Clique com o mouse ou toque na tela(mobile) para voar</span>
                </div>
                <div className={styles.controlItem}>
                  <span className={styles.controlBadge}>Espaço / ↑</span>
                  <span>Pressione a barra de espaço ou a seta para cima</span>
                </div>
              </div>

              <button
                type="button"
                className={styles.startButton}
                onClick={() => setHasStarted(true)}
              >
                Start
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
