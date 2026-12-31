import { inject, Component, HostListener, ChangeDetectorRef, Injectable, signal, OnInit, OnDestroy, NgZone, ViewChild } from '@angular/core';
import { BetHalfDoubleComponent } from '../../shared/bet-half-double/bet-half-double.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { GameEngineApiService } from '../../../Services/game-engine-api.service';
import { GameBetLimitsService, BetLimits } from '../../../Services/game-bet-limits.service';
import { GameWalletPanelComponent } from '../../shared/game-wallet-panel/game-wallet-panel.component';
import { GameBackButtonComponent } from '../../shared/game-back-button/game-back-button.component';
import { VaultWinService } from '../../../Services/vault-win.service';

// ==========================================
// 1. GAME MODELS & LOGIC
// ==========================================

export enum Suit {
  SPADES = 'SPADES',
  HEARTS = 'HEARTS',
  DIAMONDS = 'DIAMONDS',
  CLUBS = 'CLUBS',
}

export enum Rank {
  TWO = 2,
  THREE = 3,
  FOUR = 4,
  FIVE = 5,
  SIX = 6,
  SEVEN = 7,
  EIGHT = 8,
  NINE = 9,
  TEN = 10,
  JACK = 11,
  QUEEN = 12,
  KING = 13,
  ACE = 14,
}

export enum HandType {
  TRAIL = 'TRAIL',                     // Three of a Kind
  PURE_SEQUENCE = 'PURE_SEQUENCE',     // Straight Flush
  SEQUENCE = 'SEQUENCE',               // Straight
  FLUSH = 'FLUSH',                     // Flush
  PAIR = 'PAIR',                       // Pair
  HIGH_CARD = 'HIGH_CARD',             // High Card
}

export interface HandTypeInfo {
  type: HandType;
  name: string;
  multiplier: number;
  targetProbability: number;
  description: string;
}

export const HAND_PAYOUTS: Record<HandType, HandTypeInfo> = {
  [HandType.TRAIL]: {
    type: HandType.TRAIL,
    name: 'Trail (Three of a Kind)',
    multiplier: 10,
    targetProbability: 0.05,
    description: '3 cards of the same rank (e.g., A-A-A, 3-3-3)',
  },
  [HandType.PURE_SEQUENCE]: {
    type: HandType.PURE_SEQUENCE,
    name: 'Pure Sequence (Straight Flush)',
    multiplier: 7,
    targetProbability: 0.10,
    description: '3 consecutive cards of the same suit (e.g., A-2-3 of Hearts)',
  },
  [HandType.SEQUENCE]: {
    type: HandType.SEQUENCE,
    name: 'Sequence (Straight)',
    multiplier: 5,
    targetProbability: 0.20,
    description: '3 consecutive cards of mixed suits (e.g., 4-5-6)',
  },
  [HandType.FLUSH]: {
    type: HandType.FLUSH,
    name: 'Flush',
    multiplier: 3,
    targetProbability: 0.30,
    description: '3 cards of the same suit',
  },
  [HandType.PAIR]: {
    type: HandType.PAIR,
    name: 'Pair',
    multiplier: 2,
    targetProbability: 0.35,
    description: '2 cards of the same rank',
  },
  [HandType.HIGH_CARD]: {
    type: HandType.HIGH_CARD,
    name: 'High Card',
    multiplier: 0,
    targetProbability: 0.50,
    description: 'No matching combination',
  },
};

export interface CardData {
  suit: Suit;
  rank: Rank;
  id: string;
}

export interface HandEvaluation {
  handType: HandType;
  handName: string;
  multiplier: number;
  rankScore: number;
  description: string;
  keyCards: CardData[];
}

export interface RoundResult {
  roundNumber: number;
  betAmount: number;
  cards: CardData[];
  evaluation: HandEvaluation;
  payoutMultiplier: number;
  coinsWon: number;
  netProfit: number;
  startBalance: number;
  endBalance: number;
  timestamp: Date;
}

export interface HandDistributionStats {
  count: number;
  empiricalPercentage: number;
  targetPercentage: number;
}

export interface GameStats {
  totalRounds: number;
  totalBets: number;
  totalPayouts: number;
  totalNetProfit: number;
  biggestWin: number;
  distribution: Record<HandType, HandDistributionStats>;
}

export type GameState = 'IDLE' | 'SHUFFLING' | 'DEALING' | 'EVALUATING' | 'RESULT';

export class Card implements CardData {
  public readonly suit: Suit;
  public readonly rank: Rank;
  public readonly id: string;

  constructor(suit: Suit, rank: Rank) {
    this.suit = suit;
    this.rank = rank;
    this.id = `${rank}_OF_${suit}`;
  }

  get suitSymbol(): string {
    switch (this.suit) {
      case Suit.SPADES: return '♠';
      case Suit.HEARTS: return '♥';
      case Suit.DIAMONDS: return '♦';
      case Suit.CLUBS: return '♣';
    }
  }

  get isRed(): boolean {
    return this.suit === Suit.HEARTS || this.suit === Suit.DIAMONDS;
  }

  get rankLabel(): string {
    switch (this.rank) {
      case Rank.ACE: return 'A';
      case Rank.KING: return 'K';
      case Rank.QUEEN: return 'Q';
      case Rank.JACK: return 'J';
      case Rank.TEN: return '10';
      default: return this.rank.toString();
    }
  }

  get fullName(): string {
    const suitName = this.suit.charAt(0) + this.suit.slice(1).toLowerCase();
    return `${this.rankLabel} of ${suitName}`;
  }

  toData(): CardData {
    return {
      suit: this.suit,
      rank: this.rank,
      id: this.id,
    };
  }

  static fromData(data: CardData): Card {
    return new Card(data.suit, data.rank);
  }
}

export class Deck {
  private cards: Card[] = [];

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.cards = [];
    const suits = [Suit.SPADES, Suit.HEARTS, Suit.DIAMONDS, Suit.CLUBS];
    const ranks = [
      Rank.TWO, Rank.THREE, Rank.FOUR, Rank.FIVE, Rank.SIX,
      Rank.SEVEN, Rank.EIGHT, Rank.NINE, Rank.TEN,
      Rank.JACK, Rank.QUEEN, Rank.KING, Rank.ACE,
    ];

    for (const suit of suits) {
      for (const rank of ranks) {
        this.cards.push(new Card(suit, rank));
      }
    }
  }

  public shuffle(): void {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  public deal(count: number = 3): Card[] {
    if (this.cards.length < count) {
      this.reset();
      this.shuffle();
    }

    const dealt: Card[] = [];
    for (let i = 0; i < count; i++) {
      const card = this.cards.pop();
      if (card) {
        dealt.push(card);
      }
    }
    return dealt;
  }

  public get remainingCount(): number {
    return this.cards.length;
  }
}

export class HandEvaluator {
  public static evaluate(cards: Card[]): HandEvaluation {
    if (cards.length !== 3) {
      throw new Error('HandEvaluator requires exactly 3 cards.');
    }

    const sortedCards = [...cards].sort((a, b) => b.rank - a.rank);

    const isFlush = this.checkFlush(sortedCards);
    const sequenceResult = this.checkSequence(sortedCards);
    const isTrail = this.checkTrail(sortedCards);
    const pairResult = this.checkPair(sortedCards);

    if (isTrail) {
      const rank = sortedCards[0].rank;
      const rankScore = 600000 + rank;
      const info = HAND_PAYOUTS[HandType.TRAIL];

      return {
        handType: HandType.TRAIL,
        handName: info.name,
        multiplier: info.multiplier,
        rankScore,
        description: `Trail of ${sortedCards[0].rankLabel}'s!`,
        keyCards: sortedCards.map((c) => c.toData()),
      };
    }

    if (isFlush && sequenceResult.isSequence) {
      const rankScore = 500000 + sequenceResult.sequenceValue;
      const info = HAND_PAYOUTS[HandType.PURE_SEQUENCE];

      return {
        handType: HandType.PURE_SEQUENCE,
        handName: info.name,
        multiplier: info.multiplier,
        rankScore,
        description: `Pure Sequence (${sequenceResult.description})`,
        keyCards: sortedCards.map((c) => c.toData()),
      };
    }

    if (sequenceResult.isSequence) {
      const rankScore = 400000 + sequenceResult.sequenceValue;
      const info = HAND_PAYOUTS[HandType.SEQUENCE];

      return {
        handType: HandType.SEQUENCE,
        handName: info.name,
        multiplier: info.multiplier,
        rankScore,
        description: `Sequence (${sequenceResult.description})`,
        keyCards: sortedCards.map((c) => c.toData()),
      };
    }

    if (isFlush) {
      const tieBreaker = sortedCards[0].rank * 100 + sortedCards[1].rank * 10 + sortedCards[2].rank;
      const rankScore = 300000 + tieBreaker;
      const info = HAND_PAYOUTS[HandType.FLUSH];

      return {
        handType: HandType.FLUSH,
        handName: info.name,
        multiplier: info.multiplier,
        rankScore,
        description: `Flush in ${sortedCards[0].suitSymbol} (${sortedCards[0].rankLabel} High)`,
        keyCards: sortedCards.map((c) => c.toData()),
      };
    }

    if (pairResult.isPair) {
      const rankScore = 200000 + pairResult.pairRank * 100 + pairResult.kickerRank;
      const info = HAND_PAYOUTS[HandType.PAIR];

      return {
        handType: HandType.PAIR,
        handName: info.name,
        multiplier: info.multiplier,
        rankScore,
        description: `Pair of ${pairResult.pairLabel}'s (${pairResult.kickerLabel} Kicker)`,
        keyCards: sortedCards.map((c) => c.toData()),
      };
    }

    const tieBreaker = sortedCards[0].rank * 100 + sortedCards[1].rank * 10 + sortedCards[2].rank;
    const rankScore = 100000 + tieBreaker;
    const info = HAND_PAYOUTS[HandType.HIGH_CARD];

    return {
      handType: HandType.HIGH_CARD,
      handName: info.name,
      multiplier: info.multiplier,
      rankScore,
      description: `${sortedCards[0].rankLabel} High (${sortedCards[1].rankLabel}, ${sortedCards[2].rankLabel})`,
      keyCards: sortedCards.map((c) => c.toData()),
    };
  }

  private static checkFlush(cards: Card[]): boolean {
    return cards[0].suit === cards[1].suit && cards[1].suit === cards[2].suit;
  }

  private static checkSequence(cards: Card[]): {
    isSequence: boolean;
    sequenceValue: number;
    description: string;
  } {
    const r0 = cards[0].rank;
    const r1 = cards[1].rank;
    const r2 = cards[2].rank;

    if (r0 === Rank.ACE && r1 === Rank.THREE && r2 === Rank.TWO) {
      return {
        isSequence: true,
        sequenceValue: 15,
        description: 'A-2-3',
      };
    }

    if (r0 === r1 + 1 && r1 === r2 + 1) {
      return {
        isSequence: true,
        sequenceValue: r0,
        description: `${cards[0].rankLabel}-${cards[1].rankLabel}-${cards[2].rankLabel}`,
      };
    }

    return { isSequence: false, sequenceValue: 0, description: '' };
  }

  private static checkTrail(cards: Card[]): boolean {
    return cards[0].rank === cards[1].rank && cards[1].rank === cards[2].rank;
  }

  private static checkPair(cards: Card[]): {
    isPair: boolean;
    pairRank: number;
    kickerRank: number;
    pairLabel: string;
    kickerLabel: string;
  } {
    if (cards[0].rank === cards[1].rank) {
      return {
        isPair: true,
        pairRank: cards[0].rank,
        kickerRank: cards[2].rank,
        pairLabel: cards[0].rankLabel,
        kickerLabel: cards[2].rankLabel,
      };
    }

    if (cards[1].rank === cards[2].rank) {
      return {
        isPair: true,
        pairRank: cards[1].rank,
        kickerRank: cards[0].rank,
        pairLabel: cards[1].rankLabel,
        kickerLabel: cards[0].rankLabel,
      };
    }

    if (cards[0].rank === cards[2].rank) {
      return {
        isPair: true,
        pairRank: cards[0].rank,
        kickerRank: cards[1].rank,
        pairLabel: cards[0].rankLabel,
        kickerLabel: cards[1].rankLabel,
      };
    }

    return {
      isPair: false,
      pairRank: 0,
      kickerRank: 0,
      pairLabel: '',
      kickerLabel: '',
    };
  }
}

// ==========================================
// 2. AUDIO SERVICE
// ==========================================

@Injectable({
  providedIn: 'root',
})
export class AudioService {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;

  constructor() {
    const savedMute = localStorage.getItem('three_card_brag_muted');
    if (savedMute !== null) {
      this.isMuted = savedMute === 'true';
    }
  }

  private initCtx() {
    if (!this.ctx) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        this.ctx = new AudioCtxClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    localStorage.setItem('three_card_brag_muted', String(this.isMuted));
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public playChipSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, this.ctx.currentTime + 0.05);

    gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.05);
  }

  public playShuffleSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        if (!this.ctx) return;
        const bufferSize = this.ctx.sampleRate * 0.03;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let j = 0; j < bufferSize; j++) {
          data[j] = Math.random() * 2 - 1;
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1500 + i * 150;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.03);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        noise.start();
      }, i * 40);
    }
  }

  public playCardDealSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const bufferSize = this.ctx.sampleRate * 0.06;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2000, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(400, this.ctx.currentTime + 0.06);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.06);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    noise.start();
  }

  public playWinSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      setTimeout(() => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.3);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.3);
      }, index * 80);
    });
  }

  public playJackpotSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const arpeggio = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    arpeggio.forEach((freq, idx) => {
      setTimeout(() => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

        gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.4);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.4);
      }, idx * 60);
    });
  }

  public playLossSound() {
    if (this.isMuted) return;
    this.initCtx();
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(110, this.ctx.currentTime + 0.25);

    gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.25);
  }
}

// ==========================================
// 3. GAME SERVICE
// ==========================================

export const INITIAL_BALANCE = 10000;

export interface BetValidation {
  isValid: boolean;
  errorMessage?: string;
}

@Injectable({
  providedIn: 'root',
})
export class GameService {
  // Real money: the CARDBRAG3 game wallet, fed by the wallet panel (see AppComponent).
  private balance = signal<number>(0);
  private currentBet = signal<number>(1);
  private gameState = signal<GameState>('IDLE');
  private roundCount = signal<number>(0);
  private currentCards = signal<CardData[]>([]);
  private currentEvaluation = signal<HandEvaluation | null>(null);
  private history = signal<RoundResult[]>([]);
  private dealMode = signal<'STANDARD' | 'TARGET_DISTRIBUTION'>('STANDARD');

  private deck: Deck;

  private handTypeCounts: Record<HandType, number> = {
    [HandType.TRAIL]: 0,
    [HandType.PURE_SEQUENCE]: 0,
    [HandType.SEQUENCE]: 0,
    [HandType.FLUSH]: 0,
    [HandType.PAIR]: 0,
    [HandType.HIGH_CARD]: 0,
  };

  constructor() {
    this.deck = new Deck();
    this.deck.shuffle();
  }

  public readonly balanceSignal = this.balance.asReadonly();
  public readonly currentBetSignal = this.currentBet.asReadonly();
  public readonly gameStateSignal = this.gameState.asReadonly();
  public readonly roundCountSignal = this.roundCount.asReadonly();
  public readonly currentCardsSignal = this.currentCards.asReadonly();
  public readonly currentEvaluationSignal = this.currentEvaluation.asReadonly();
  public readonly historySignal = this.history.asReadonly();
  public readonly dealModeSignal = this.dealMode.asReadonly();

  public getBalance(): number {
    return this.balance();
  }

  public getCurrentBet(): number {
    return this.currentBet();
  }

  public getGameState(): GameState {
    return this.gameState();
  }

  public setGameState(state: GameState): void {
    this.gameState.set(state);
  }

  public getRoundCount(): number {
    return this.roundCount();
  }

  public getCurrentCards(): CardData[] {
    return this.currentCards();
  }

  public getCurrentEvaluation(): HandEvaluation | null {
    return this.currentEvaluation();
  }

  public getHistory(): RoundResult[] {
    return [...this.history()];
  }

  public getDealMode(): 'STANDARD' | 'TARGET_DISTRIBUTION' {
    return this.dealMode();
  }

  public setDealMode(mode: 'STANDARD' | 'TARGET_DISTRIBUTION'): void {
    this.dealMode.set(mode);
  }

  public validateBet(amount: number): BetValidation {
    if (isNaN(amount) || amount <= 0) {
      return { isValid: false, errorMessage: 'Bet must be a positive number greater than 0.' };
    }
    const { minBet, maxBet } = this.limits();
    if (amount < minBet || amount > maxBet) {
      return { isValid: false, errorMessage: `Bet must be between ${minBet} and ${maxBet}.` };
    }
    if (amount > this.balance()) {
      return {
        isValid: false,
        errorMessage: `Bet amount (${amount.toLocaleString()} coins) exceeds current balance (${this.balance().toLocaleString()} coins).`,
      };
    }
    return { isValid: true };
  }

  public setBet(amount: number): boolean {
    const validation = this.validateBet(amount);
    if (validation.isValid) {
      this.currentBet.set(amount);
      return true;
    }
    return false;
  }

  public resetBalance(amount: number = INITIAL_BALANCE): void {
    this.balance.set(amount);
    this.gameState.set('IDLE');
  }

  public setBalance(amount: number): void {
    this.balance.set(amount);
  }

  // Bet range from GameEngineConfig (CARDBRAG3) - loaded by the component on open.
  private limits = signal<BetLimits>({ minBet: 1, maxBet: 100 });
  public getLimits(): BetLimits {
    return this.limits();
  }
  public setLimits(limits: BetLimits): void {
    this.limits.set(limits);
    const bet = this.currentBet();
    if (bet < limits.minBet || bet > limits.maxBet) {
      this.currentBet.set(Math.min(limits.maxBet, Math.max(limits.minBet, bet)));
    }
  }

  // A hand of exactly this type, dealt by shuffling until the evaluator agrees. The type is the
  // SERVER's verdict (InstantGame/PlaceBet, key = hand type, or HIGH_CARD for a loss) - the deal
  // only makes the cards on screen match it. Rare hands (trail, pure sequence) are ~1 in 450
  // shuffles, so the cap is generous; a shuffle is microseconds.
  private dealHandOfType(handType: HandType): Card[] {
    let cards: Card[] = [];
    for (let attempt = 0; attempt < 20000; attempt++) {
      this.deck.shuffle();
      cards = this.deck.deal(3);
      if (HandEvaluator.evaluate(cards).handType === handType) return cards;
    }
    return cards;
  }

  // Shows the round the server already settled: it debited the bet, decided the hand and credited
  // any win, so coinsWon/endBalance come from it, never from the client.
  public playRound(handType: HandType, coinsWon: number, endBalance: number): RoundResult {
    const currentBetValue = this.currentBet();
    const startBalance = this.balance();

    this.roundCount.update((r) => r + 1);

    const dealtCards = this.dealHandOfType(handType);

    const cardDataList = dealtCards.map((c) => c.toData());
    this.currentCards.set(cardDataList);

    const evaluation = HandEvaluator.evaluate(dealtCards);
    this.currentEvaluation.set(evaluation);

    const multiplier = evaluation.multiplier;
    const netProfit = coinsWon - currentBetValue;

    if (Number.isFinite(endBalance)) this.balance.set(endBalance);

    this.handTypeCounts[evaluation.handType]++;

    const result: RoundResult = {
      roundNumber: this.roundCount(),
      betAmount: currentBetValue,
      cards: cardDataList,
      evaluation,
      payoutMultiplier: multiplier,
      coinsWon,
      netProfit,
      startBalance,
      endBalance: this.balance(),
      timestamp: new Date(),
    };

    this.history.update((h) => [result, ...h]);
    this.gameState.set('RESULT');

    return result;
  }

  private dealTargetProbabilityHand(): Card[] {
    const rand = Math.random();
    const weights = [
      { type: HandType.TRAIL, weight: 0.05 },
      { type: HandType.PURE_SEQUENCE, weight: 0.10 },
      { type: HandType.SEQUENCE, weight: 0.20 },
      { type: HandType.FLUSH, weight: 0.30 },
      { type: HandType.PAIR, weight: 0.35 },
      { type: HandType.HIGH_CARD, weight: 0.50 },
    ];

    const totalWeight = weights.reduce((acc, w) => acc + w.weight, 0);
    let cumulative = 0;
    const targetRand = rand * totalWeight;

    let targetType = HandType.HIGH_CARD;
    for (const item of weights) {
      cumulative += item.weight;
      if (targetRand <= cumulative) {
        targetType = item.type;
        break;
      }
    }

    for (let attempt = 0; attempt < 50; attempt++) {
      this.deck.shuffle();
      const testCards = this.deck.deal(3);
      const evalResult = HandEvaluator.evaluate(testCards);
      if (evalResult.handType === targetType) {
        return testCards;
      }
    }

    this.deck.shuffle();
    return this.deck.deal(3);
  }

  public getStats(): GameStats {
    let totalBets = 0;
    let totalPayouts = 0;
    let biggestWin = 0;

    const historyList = this.history();
    for (const r of historyList) {
      totalBets += r.betAmount;
      totalPayouts += r.coinsWon;
      if (r.coinsWon > biggestWin) {
        biggestWin = r.coinsWon;
      }
    }

    const totalRounds = this.roundCount();

    const distribution: Record<HandType, HandDistributionStats> = {
      [HandType.TRAIL]: {
        count: this.handTypeCounts[HandType.TRAIL],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.TRAIL] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.TRAIL].targetProbability * 100,
      },
      [HandType.PURE_SEQUENCE]: {
        count: this.handTypeCounts[HandType.PURE_SEQUENCE],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.PURE_SEQUENCE] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.PURE_SEQUENCE].targetProbability * 100,
      },
      [HandType.SEQUENCE]: {
        count: this.handTypeCounts[HandType.SEQUENCE],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.SEQUENCE] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.SEQUENCE].targetProbability * 100,
      },
      [HandType.FLUSH]: {
        count: this.handTypeCounts[HandType.FLUSH],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.FLUSH] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.FLUSH].targetProbability * 100,
      },
      [HandType.PAIR]: {
        count: this.handTypeCounts[HandType.PAIR],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.PAIR] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.PAIR].targetProbability * 100,
      },
      [HandType.HIGH_CARD]: {
        count: this.handTypeCounts[HandType.HIGH_CARD],
        empiricalPercentage: totalRounds > 0 ? (this.handTypeCounts[HandType.HIGH_CARD] / totalRounds) * 100 : 0,
        targetPercentage: HAND_PAYOUTS[HandType.HIGH_CARD].targetProbability * 100,
      },
    };

    return {
      totalRounds,
      totalBets,
      totalPayouts,
      totalNetProfit: totalPayouts - totalBets,
      biggestWin,
      distribution,
    };
  }
}

// ==========================================
// 4. MAIN APP COMPONENT
// ==========================================

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [BetHalfDoubleComponent, CommonModule, FormsModule, GameWalletPanelComponent, GameBackButtonComponent],
  templateUrl: './card-brag-3.component.html',
  styleUrl: './card-brag-3.component.scss'
})
export class AppComponent implements OnInit, OnDestroy {
  private vaultWin = inject(VaultWinService);
  // Loader States
  public isLoading: boolean = true;
  public loadingProgress: number = 0;
  private loaderInterval: any = null;

  public isDealing: boolean = false;
  public lastCoinsWon: number = 0;
  public currentEvaluation: HandEvaluation | null = null;

  public isRulesOpen: boolean = false;
  public isStatsOpen: boolean = false;
  public showResultModal: boolean = false;
  customerId: string = '';
  @ViewChild('walletPanel') walletPanel?: GameWalletPanelComponent;

  public chipOptions: number[] = [25, 50, 100, 250, 500, 1000];
  public payoutsList = Object.values(HAND_PAYOUTS);

  // Security Flags & State
  public isDevToolsOpen: boolean = false;
  public showDevToolsWarningModal: boolean = false;
  public showInspectClosedModal: boolean = false;
  private devToolsCheckInterval: any = null;

  constructor(
    public gameService: GameService,
    public audioService: AudioService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    private engine: GameEngineApiService,
    private betLimits: GameBetLimitsService
  ) {}

  ngOnInit(): void {
    this.runInitialLoader();
    this.customerId = localStorage.getItem('customerId') || '';
    this.betLimits.load('CARDBRAG3').then(l => {
      this.gameService.setLimits(l);
      this.chipOptions = this.betLimits.presets([25, 50, 100, 250, 500, 1000], l);
      this.cdr.detectChanges();
    });
    // Inspect guard: none in this component - GameGuardService guards every game page from one place.
  }

  // ==========================================
  // LOADER PROGRESSION & START GAME
  // ==========================================
  private runInitialLoader(): void {
    this.isLoading = true;
    this.loadingProgress = 0;

    this.loaderInterval = setInterval(() => {
      const increment = Math.floor(Math.random() * 8) + 3;
      this.loadingProgress += increment;

      if (this.loadingProgress >= 100) {
        this.loadingProgress = 100;
        clearInterval(this.loaderInterval);
      }
      this.cdr.detectChanges();
    }, 50);
  }

  public startGame(): void {
    this.audioService.playChipSound();
    this.isLoading = false;
    this.cdr.detectChanges();
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(e: KeyboardEvent): void {
    if (
      e.code === 'Space' &&
      !this.isLoading &&
      !this.isDealing &&
      !this.isRulesOpen &&
      !this.isStatsOpen &&
      !this.isDevToolsOpen
    ) {
      e.preventDefault();
      this.handlePlayRound();
    }
  }

  public restartGameAfterInspect(): void {
    window.location.reload();
  }

  ngOnDestroy(): void {
    if (this.devToolsCheckInterval) {
      clearInterval(this.devToolsCheckInterval);
    }
    if (this.loaderInterval) {
      clearInterval(this.loaderInterval);
    }
  }

  public handleToggleDealMode(): void {
    if (this.isDevToolsOpen) return;
    const nextMode =
      this.gameService.getDealMode() === 'STANDARD'
        ? 'TARGET_DISTRIBUTION'
        : 'STANDARD';
    this.gameService.setDealMode(nextMode);
  }

  public selectChip(chip: number): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    this.audioService.playChipSound();
    this.gameService.setBet(chip);
  }

  public halveBet(): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    this.gameService.setBet(this.betLimits.clamp(this.gameService.getCurrentBet() / 2, this.gameService.getLimits()));
  }

  // Typed amount: any value is accepted and snapped into the GameEngineConfig min/max
  public onBetInput(event: Event): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    const input = event.target as HTMLInputElement;
    this.gameService.setBet(this.betLimits.clamp(parseFloat(input.value), this.gameService.getLimits()));
    input.value = String(this.gameService.getCurrentBet());
  }

  public adjustBet(delta: number): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    const current = this.gameService.getCurrentBet();
    const { minBet, maxBet } = this.gameService.getLimits();
    const cap = Math.min(maxBet, this.gameService.getBalance());
    const newBet = Math.min(cap, Math.max(minBet, current + delta));
    this.audioService.playChipSound();
    this.gameService.setBet(newBet);
  }

  public doubleBet(): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    const current = this.gameService.getCurrentBet();
    const newBet = Math.min(this.gameService.getBalance(), this.gameService.getLimits().maxBet, current * 2);
    if (newBet > 0) {
      this.audioService.playChipSound();
      this.gameService.setBet(newBet);
    }
  }

  public maxBet(): void {
    if (this.isDevToolsOpen || this.isDealing) return;
    const max = Math.min(this.gameService.getBalance(), this.gameService.getLimits().maxBet);
    if (max > 0) {
      this.audioService.playChipSound();
      this.gameService.setBet(max);
    }
  }

  public getSuitSymbol(suit: Suit): string {
    switch (suit) {
      case Suit.SPADES: return '♠';
      case Suit.HEARTS: return '♥';
      case Suit.DIAMONDS: return '♦';
      case Suit.CLUBS: return '♣';
    }
  }

  public isSuitRed(suit: Suit): boolean {
    return suit === Suit.HEARTS || suit === Suit.DIAMONDS;
  }

  public getRankLabel(rank: Rank): string {
    switch (rank) {
      case Rank.ACE: return 'A';
      case Rank.KING: return 'K';
      case Rank.QUEEN: return 'Q';
      case Rank.JACK: return 'J';
      case Rank.TEN: return '10';
      default: return rank.toString();
    }
  }

  public handlePlayRound(): void {
    if (this.isDealing) return;

    const validation = this.gameService.validateBet(this.gameService.getCurrentBet());
    if (!validation.isValid) {
      const bet = this.gameService.getCurrentBet();
      if (bet > this.gameService.getBalance()) {
        this.walletPanel?.openDeposit();
      } else {
        alert(validation.errorMessage);
      }
      return;
    }
    if (!this.customerId) {
      alert('Please log in again.');
      return;
    }

    this.showResultModal = false;
    this.isDealing = true;
    this.currentEvaluation = null;
    this.audioService.playShuffleSound();
    this.cdr.detectChanges();

    // The server debits the bet, decides the hand and credits any win in this one call; the
    // dealing animation below just waits at least its usual time, then deals a matching hand.
    const startedAt = Date.now();
    firstValueFrom(this.engine.placeInstantBet(this.customerId, 'CARDBRAG3', this.gameService.getCurrentBet()))
      .then(r => (r?.responseCode === 200 && r.data ? r.data : { error: r?.errorMessage || 'Deal failed. Please try again.' }))
      .catch(() => ({ error: 'Deal failed. Please try again.' }))
      .then((data: any) => {
        setTimeout(() => this.revealRound(data), Math.max(0, 1800 - (Date.now() - startedAt)));
      });
  }

  private revealRound(data: any): void {
    if (data.error) {
      this.isDealing = false;
      this.walletPanel?.refresh();
      this.cdr.detectChanges();
      alert(data.error);
      return;
    }

    {
      this.audioService.playCardDealSound();

      try {
        const handType = data.isWin ? (data.outcomeKey as HandType) : HandType.HIGH_CARD;
        const roundResult = this.gameService.playRound(handType, Number(data.winAmount) || 0, Number(data.currentBalance));
        this.walletPanel?.refresh();
        this.lastCoinsWon = roundResult.coinsWon;
        this.currentEvaluation = roundResult.evaluation;
        this.isDealing = false;
        this.cdr.detectChanges();

        setTimeout(() => {
          if (!this.isDevToolsOpen) {
            if (roundResult.coinsWon > 0) {
              if (
                roundResult.evaluation.handType === HandType.TRAIL ||
                roundResult.evaluation.handType === HandType.PURE_SEQUENCE
              ) {
                this.audioService.playJackpotSound();
              } else {
                this.audioService.playWinSound();
              }
            } else {
              this.audioService.playLossSound();
            }

            this.vaultWin.celebrate(roundResult.coinsWon, roundResult.betAmount);
            this.showResultModal = true;
          }
          this.cdr.detectChanges();
        }, 1800);
      } catch (err) {
        this.isDealing = false;
        this.cdr.detectChanges();
      }
    }
  }
}