import { startGame } from './game';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('canvas #game not found');
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2d context unavailable');

startGame(ctx, canvas);
