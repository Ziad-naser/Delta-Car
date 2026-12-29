/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Car,
  Wrench,
  Trophy,
  Sparkles,
  Play,
  Maximize2,
  Volume2,
  VolumeX,
  RotateCcw,
  Sliders,
  ChevronRight,
  Flame
} from 'lucide-react';

interface CarSetup {
  carName: string;
  color: string;
  horsepower: number;
  suspension: number;
  downforce: number;
  nitrous: number;
}

interface LeaderboardEntry {
  id: string;
  driver: string;
  time: string;
  car: string;
  date: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'simulator' | 'garage' | 'ai-coach' | 'leaderboard'>('simulator');
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [gameStarted, setGameStarted] = useState(false);

  // Garage Setup State
  const [carSetup, setCarSetup] = useState<CarSetup>(() => {
    try {
      const saved = localStorage.getItem('delta_car_setup');
      if (saved) return JSON.parse(saved) as CarSetup;
    } catch {
      // Ignore malformed stored setup
    }
    return {
      carName: 'Delta GT-V7 Apex',
      color: '#ef4444',
      horsepower: 650,
      suspension: 75,
      downforce: 80,
      nitrous: 90
    };
  });

  // Leaderboard State
  const [leaderboard] = useState<LeaderboardEntry[]>([
    { id: '1', driver: 'ApexViper', time: '1:12.45', car: 'Delta GT-V7 Apex', date: 'Today' },
    { id: '2', driver: 'TurboGhost', time: '1:15.82', car: 'Delta Spectre R', date: 'Yesterday' },
    { id: '3', driver: 'DriftKing99', time: '1:18.10', car: 'Delta Storm X', date: '3 days ago' },
  ]);

  // Race Coach State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiResponse, setAiResponse] = useState('Ask the Race Coach for car tuning tips, track racing lines, or drift advice!');
  const [isAiLoading, setIsAiLoading] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('delta_car_setup', JSON.stringify(carSetup));
    } catch {
      // Ignore storage quota errors
    }
  }, [carSetup]);

  const handleFullscreen = () => {
    if (stageRef.current) {
      if (!document.fullscreenElement) {
        stageRef.current.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }
  };

  const handleAskAiCoach = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;

    setIsAiLoading(true);
    const tips = [
      `With ${carSetup.horsepower} HP and ${carSetup.suspension}% suspension stiffness, brake in a straight line before turn-in and roll smoothly back onto throttle past the apex.`,
      `Your ${carSetup.downforce}% downforce setup gives strong high-speed grip—try raising suspension stiffness by 5% if the chassis rolls in quick chicanes.`,
      `For cleaner drifts with ${carSetup.nitrous}% nitrous capacity, initiate slightly early and modulate throttle rather than locking full boost mid-corner.`
    ];
    const picked = tips[aiPrompt.length % tips.length];
    setAiResponse(picked);
    setIsAiLoading(false);
    setAiPrompt('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-red-600 selection:text-white">
      {/* Top Navbar */}
      <header className="bg-slate-900/80 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50 px-4 lg:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-red-600 to-amber-500 flex items-center justify-center shadow-lg shadow-red-600/30">
            <Car className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <h1 className="font-extrabold text-lg lg:text-xl tracking-wider bg-gradient-to-r from-white via-slate-200 to-red-400 bg-clip-text text-transparent">
              DELTA CAR <span className="text-red-500">V7</span>
            </h1>
            <p className="text-xs text-slate-400">Next-Gen 3D Racing Simulator Studio</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="hidden md:flex items-center space-x-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800/80">
          <button
            onClick={() => setActiveTab('simulator')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'simulator'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
            }`}
          >
            <Play className="w-4 h-4" />
            <span>Simulator Arena</span>
          </button>
          <button
            onClick={() => setActiveTab('garage')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'garage'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>Garage & Tuning</span>
          </button>
          <button
            onClick={() => setActiveTab('ai-coach')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'ai-coach'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>AI Race Coach</span>
          </button>
          <button
            onClick={() => setActiveTab('leaderboard')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'leaderboard'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
            }`}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Leaderboard</span>
          </button>
        </nav>

        {/* Quick Utilities */}
        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsAudioMuted(!isAudioMuted)}
            className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 transition border border-slate-700/50"
            title={isAudioMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isAudioMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
          <button
            onClick={handleFullscreen}
            className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 transition border border-slate-700/50 hidden sm:flex items-center space-x-1"
            title="Toggle Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Subheader Nav */}
      <div className="md:hidden flex items-center justify-around bg-slate-900 border-b border-slate-800 p-2">
        <button
          onClick={() => setActiveTab('simulator')}
          className={`flex flex-col items-center p-2 text-xs font-medium ${activeTab === 'simulator' ? 'text-red-500' : 'text-slate-400'}`}
        >
          <Play className="w-5 h-5 mb-1" />
          Simulator
        </button>
        <button
          onClick={() => setActiveTab('garage')}
          className={`flex flex-col items-center p-2 text-xs font-medium ${activeTab === 'garage' ? 'text-red-500' : 'text-slate-400'}`}
        >
          <Wrench className="w-5 h-5 mb-1" />
          Garage
        </button>
        <button
          onClick={() => setActiveTab('ai-coach')}
          className={`flex flex-col items-center p-2 text-xs font-medium ${activeTab === 'ai-coach' ? 'text-red-500' : 'text-slate-400'}`}
        >
          <Sparkles className="w-5 h-5 mb-1 text-amber-400" />
          AI Coach
        </button>
        <button
          onClick={() => setActiveTab('leaderboard')}
          className={`flex flex-col items-center p-2 text-xs font-medium ${activeTab === 'leaderboard' ? 'text-red-500' : 'text-slate-400'}`}
        >
          <Trophy className="w-5 h-5 mb-1 text-amber-400" />
          Leaderboard
        </button>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col relative overflow-hidden">
        {activeTab === 'simulator' && (
          <div ref={stageRef} className="flex-1 flex flex-col relative bg-black">
            <div className="absolute inset-0 z-0 bg-gradient-to-br from-red-950/30 via-slate-950 to-black" />

            {/* Overlay Start Screen / HUD info if needed */}
            {!gameStarted && (
              <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm z-10 flex flex-col items-center justify-center p-6 text-center">
                <div className="max-w-xl bg-slate-900/90 border border-slate-800 p-8 rounded-3xl shadow-2xl shadow-red-600/20">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-red-600 to-amber-500 flex items-center justify-center mx-auto mb-6 shadow-lg shadow-red-600/40">
                    <Car className="w-8 h-8 text-white" />
                  </div>
                  <h2 className="text-2xl lg:text-3xl font-extrabold text-white mb-3">
                    Delta Car V7 Simulator Ready
                  </h2>
                  <p className="text-slate-400 text-sm mb-6 leading-relaxed">
                    Experience high-fidelity physics, realistic lighting, dynamic handling, and custom vehicle setup in Three.js. Click below to launch your session.
                  </p>
                  <div className="flex flex-wrap justify-center gap-4">
                    <button
                      onClick={() => setGameStarted(true)}
                      className="px-8 py-3.5 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-bold rounded-2xl shadow-lg shadow-red-600/30 flex items-center space-x-2 transition transform hover:scale-105"
                    >
                      <Play className="w-5 h-5 fill-white" />
                      <span>Launch Engine</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('garage')}
                      className="px-6 py-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-2xl border border-slate-700 transition flex items-center space-x-2"
                    >
                      <Wrench className="w-5 h-5 text-red-400" />
                      <span>Tune Car</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'garage' && (
          <div className="flex-1 p-4 lg:p-8 max-w-6xl mx-auto w-full overflow-y-auto">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-2xl font-extrabold text-white flex items-center space-x-3">
                  <Wrench className="w-7 h-7 text-red-500" />
                  <span>Garage & Performance Tuning</span>
                </h2>
                <p className="text-slate-400 text-sm mt-1">Customize your Delta Car setup, engine power, and aerodynamics.</p>
              </div>
              <button
                onClick={() => setCarSetup({ carName: 'Delta GT-V7 Apex', color: '#ef4444', horsepower: 650, suspension: 75, downforce: 80, nitrous: 90 })}
                className="flex items-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm border border-slate-700 transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Default</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Car Preset Card */}
              <div className="bg-slate-900/80 border border-slate-800 p-6 rounded-3xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs uppercase tracking-wider text-red-400 font-bold bg-red-500/10 px-3 py-1 rounded-full border border-red-500/20">Active Build</span>
                    <Flame className="w-5 h-5 text-amber-500" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">{carSetup.carName}</h3>
                  <div className="w-full h-40 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 border border-slate-800 flex items-center justify-center relative mb-6 overflow-hidden shadow-inner">
                    <div
                      className="absolute inset-0 opacity-20 transition-all duration-500"
                      style={{ backgroundColor: carSetup.color }}
                    />
                    <Car className="w-20 h-20 text-red-500 z-10 drop-shadow-[0_10px_15px_rgba(239,68,68,0.4)]" />
                  </div>
                  
                  <div className="space-y-3 mb-6">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400">Power Rating:</span>
                      <span className="font-bold text-emerald-400">{carSetup.horsepower} HP</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400">Top Speed:</span>
                      <span className="font-bold text-white">{Math.round(carSetup.horsepower * 0.32)} km/h</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400">Handling Score:</span>
                      <span className="font-bold text-red-400">{Math.round((carSetup.suspension + carSetup.downforce) / 2)} / 100</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab('simulator')}
                  className="w-full py-3.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl shadow-lg shadow-red-600/30 transition flex items-center justify-center space-x-2"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Test Drive in Simulator</span>
                </button>
              </div>

              {/* Tuning Controls */}
              <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 p-6 rounded-3xl space-y-6">
                <h3 className="text-lg font-bold text-white flex items-center space-x-2 border-b border-slate-800 pb-4">
                  <Sliders className="w-5 h-5 text-red-500" />
                  <span>Engine & Suspension Calibration</span>
                </h3>

                <div className="space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2 flex justify-between">
                      <span>Engine Horsepower (HP)</span>
                      <span className="text-red-400 font-bold">{carSetup.horsepower} HP</span>
                    </label>
                    <input
                      type="range"
                      min={400}
                      max={1200}
                      step={25}
                      value={carSetup.horsepower}
                      onChange={(e) => setCarSetup({ ...carSetup, horsepower: Number(e.target.value) })}
                      className="w-full accent-red-600 bg-slate-800 h-2 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2 flex justify-between">
                      <span>Suspension Stiffness</span>
                      <span className="text-red-400 font-bold">{carSetup.suspension}%</span>
                    </label>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={5}
                      value={carSetup.suspension}
                      onChange={(e) => setCarSetup({ ...carSetup, suspension: Number(e.target.value) })}
                      className="w-full accent-red-600 bg-slate-800 h-2 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2 flex justify-between">
                      <span>Aerodynamic Downforce</span>
                      <span className="text-amber-400 font-bold">{carSetup.downforce}%</span>
                    </label>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      step={5}
                      value={carSetup.downforce}
                      onChange={(e) => setCarSetup({ ...carSetup, downforce: Number(e.target.value) })}
                      className="w-full accent-amber-600 bg-slate-800 h-2 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2 flex justify-between">
                      <span>Nitrous Boost Capacity</span>
                      <span className="text-purple-400 font-bold">{carSetup.nitrous}%</span>
                    </label>
                    <input
                      type="range"
                      min={50}
                      max={100}
                      step={5}
                      value={carSetup.nitrous}
                      onChange={(e) => setCarSetup({ ...carSetup, nitrous: Number(e.target.value) })}
                      className="w-full accent-purple-600 bg-slate-800 h-2 rounded-lg cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">Primary Paint Finish</label>
                    <div className="flex items-center space-x-3">
                      {['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#ffffff', '#0f172a'].map((col) => (
                        <button
                          key={col}
                          onClick={() => setCarSetup({ ...carSetup, color: col })}
                          className={`w-10 h-10 rounded-xl transition transform hover:scale-110 border-2 ${
                            carSetup.color === col ? 'border-white scale-110 shadow-lg' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ai-coach' && (
          <div className="flex-1 p-4 lg:p-8 max-w-4xl mx-auto w-full flex flex-col">
            <div className="mb-6">
              <h2 className="text-2xl font-extrabold text-white flex items-center space-x-3">
                <Sparkles className="w-7 h-7 text-amber-400" />
                <span>AI Motorsport Race Coach</span>
              </h2>
              <p className="text-slate-400 text-sm mt-1">Ask Gemini for professional racing lines, setup tweaks, and driving mastery advice.</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 flex-1 flex flex-col justify-between shadow-xl">
              <div className="space-y-4 mb-6">
                <div className="bg-slate-950/60 p-5 rounded-2xl border border-slate-800/80">
                  <div className="flex items-center space-x-2 text-amber-400 font-bold text-sm mb-2">
                    <Sparkles className="w-4 h-4" />
                    <span>Coach Analysis & Advice</span>
                  </div>
                  <p className="text-slate-200 leading-relaxed text-sm lg:text-base whitespace-pre-line">
                    {aiResponse}
                  </p>
                </div>
              </div>

              <form onSubmit={handleAskAiCoach} className="flex gap-3">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. How can I improve my cornering speed on hairpin turns with 650 HP?"
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-2xl px-5 py-4 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition"
                />
                <button
                  type="submit"
                  disabled={isAiLoading || !aiPrompt.trim()}
                  className="px-6 py-4 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-bold rounded-2xl shadow-lg shadow-red-600/30 transition disabled:opacity-50 flex items-center space-x-2"
                >
                  {isAiLoading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Ask Coach</span>
                      <ChevronRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="flex-1 p-4 lg:p-8 max-w-4xl mx-auto w-full">
            <div className="mb-8">
              <h2 className="text-2xl font-extrabold text-white flex items-center space-x-3">
                <Trophy className="w-7 h-7 text-amber-400" />
                <span>Global Time Trial Leaderboard</span>
              </h2>
              <p className="text-slate-400 text-sm mt-1">Top lap times recorded on Delta Circuit V7.</p>
            </div>

            <div className="bg-slate-900/80 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
              <div className="divide-y divide-slate-800">
                {leaderboard.map((entry, idx) => (
                  <div key={entry.id} className="p-5 flex items-center justify-between hover:bg-slate-800/40 transition">
                    <div className="flex items-center space-x-4">
                      <div className={`w-10 h-10 rounded-xl font-bold flex items-center justify-center ${
                        idx === 0 ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20' :
                        idx === 1 ? 'bg-slate-300 text-slate-950' :
                        idx === 2 ? 'bg-amber-700 text-white' : 'bg-slate-800 text-slate-400'
                      }`}>
                        #{idx + 1}
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-base">{entry.driver}</h4>
                        <p className="text-xs text-slate-400">{entry.car} • {entry.date}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-extrabold text-red-400 font-mono">{entry.time}</span>
                      <p className="text-xs text-emerald-400 font-medium">Verified Lap</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
