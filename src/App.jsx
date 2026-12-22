import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Clock,
  Crown,
  Gift,
  Lock,
  Plus,
  RotateCcw,
  Send,
  Share2,
  Shield,
  Snowflake,
  Sparkles,
  Volume2,
  VolumeX,
  Trophy,
  Users,
} from "lucide-react";
import { supabase, supabaseConfigured } from "./supabase";

const STORAGE_KEY = "holiday_room_2026_v5";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SANTA_BOT_NAME = "Santa Bot";
const SNAKE_LADDERS = {
  ladders: { 3: 18, 8: 26, 20: 38, 35: 54, 50: 67, 63: 81, 70: 90 },
  snakes: { 16: 6, 47: 29, 56: 36, 62: 19, 88: 68, 95: 75, 99: 78 },
};
const SNAKE_BOARD_TILES = Array.from({ length: 10 }, (_, row) => {
  const firstTile = (9 - row) * 10 + 1;
  return Array.from({ length: 10 }, (_, column) => (
    row % 2 === 0 ? firstTile + column : firstTile + 9 - column
  ));
}).flat();
const SNAKE_TOKEN_COLORS = ["bg-red-600", "bg-sky-600", "bg-amber-500", "bg-violet-600", "bg-green-700", "bg-pink-600"];

function getSnakeTilePoint(tile) {
  const rowFromBottom = Math.floor((tile - 1) / 10);
  const row = 9 - rowFromBottom;
  const offset = (tile - 1) % 10;
  const column = row % 2 === 0 ? offset : 9 - offset;
  return { x: (column + 0.5) * 10, y: (row + 0.5) * 10 };
}

function rollSnakePlayer(game, player) {
  const roll = Math.floor(Math.random() * 6) + 1;
  const previousPosition = game.positions[player] || 0;
  const landingTile = previousPosition + roll;
  let position = previousPosition;
  let event = `${player} rolled ${roll}.`;

  if (landingTile <= 100) {
    position = landingTile;
    if (SNAKE_LADDERS.ladders[landingTile]) {
      position = SNAKE_LADDERS.ladders[landingTile];
      event += ` 🎁 Climbed a ladder to ${position}!`;
    } else if (SNAKE_LADDERS.snakes[landingTile]) {
      position = SNAKE_LADDERS.snakes[landingTile];
      event += ` 🐍 Slid down to ${position}.`;
    }
  } else {
    event += " You need an exact roll to reach 100.";
  }

  const won = position === 100;
  return {
    game: {
      ...game,
      positions: { ...game.positions, [player]: position },
      lastRoll: roll,
      lastEvent: event,
      status: won ? "finished" : "playing",
      winner: won ? player : "",
    },
    won,
    event,
  };
}

const DEFAULT_GRINCH_RULES = {
  grinchSurvive: 40,
  grinchSteal: 20,
  santaSave: 35,
  correctVote: 25,
  memberWinBonus: 15,
  wrongVotePenalty: 0,
};

const GAME_VOICE_GUIDES = {
  tree: "Spin the gift wheel and fill all six numbered ornaments on your Christmas tree. No gift means your turn passes. The first player to fill every ornament wins.",
  grinch: "One Grinch secretly steals a gift. Santa chooses someone to save, then everyone votes privately. Catch the Grinch to win. Your role and vote stay private on your phone.",
  snakes: "Race to tile one hundred. Roll the dice on your turn, climb ladders, slide down snakes, and reach the Christmas tree first. In solo mode, you race against Santa Bot.",
};

const EMPTY_DATA = {
  roomName: "",
  mode: "friends",
  participants: [],
  scores: {},
  treeProgress: {},
  treeTurn: 0,
  treeWinner: "",
  budget: "",
  santaMatches: [],
  pollQuestion: "",
  pollOptions: [],
  myVote: null,
  notes: [],
  memories: [],
  snakeGames: { group: null, solo: null, couples: null },
};

function normalizeSnakeGames(snakeGames) {
  if (!snakeGames || typeof snakeGames !== "object" || Array.isArray(snakeGames)) {
    return { ...EMPTY_DATA.snakeGames };
  }
  const games = { ...EMPTY_DATA.snakeGames, ...snakeGames };
  if (
    games.solo?.status === "playing"
    && Array.isArray(games.solo.players)
    && games.solo.players.length === 1
  ) {
    const human = games.solo.players[0];
    if (typeof human !== "string" || !human.trim()) return games;
    games.solo = {
      ...games.solo,
      players: [human, SANTA_BOT_NAME],
      positions: { ...(games.solo.positions || {}), [SANTA_BOT_NAME]: 0 },
      turnIndex: 0,
    };
  }
  return games;
}

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== "object") return EMPTY_DATA;
    return {
      ...EMPTY_DATA,
      ...saved,
      participants: Array.isArray(saved.participants)
        ? saved.participants.filter((name) => typeof name === "string" && name.trim())
        : [],
      scores: saved.scores && typeof saved.scores === "object" ? saved.scores : {},
      notes: Array.isArray(saved.notes) ? saved.notes : [],
      memories: Array.isArray(saved.memories) ? saved.memories : [],
      pollOptions: Array.isArray(saved.pollOptions) ? saved.pollOptions : [],
      snakeGames: normalizeSnakeGames(saved.snakeGames),
    };
  } catch (error) {
    console.warn("Could not read the saved Holiday Room data.", error);
    return EMPTY_DATA;
  }
}

function sharedRoomData(data) {
  const { participants, ...shared } = data;
  return shared;
}

function createRoomCode() {
  const values = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(values, (value) => ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length]).join("");
}

function whatsapp(text) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

function GameVoiceButton({ active, label, onClick }) {
  const Icon = active ? VolumeX : Volume2;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${active ? "Mute" : "Play"} ${label} voice guide`}
      aria-pressed={active}
      title={`${active ? "Mute" : "Play"} voice guide`}
      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-600"
    >
      <Icon className="h-3.5 w-3.5" />
      {active ? "Mute" : "Play"}
    </button>
  );
}

export default function App() {
  const [data, setData] = useState(() => (
    new URLSearchParams(window.location.search).has("room") ? EMPTY_DATA : loadData()
  ));
  const [tab, setTab] = useState("play");
  const [gameMode, setGameMode] = useState("group");
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(Date.now());

  const [nicknameDraft, setNicknameDraft] = useState("");
  const [roomNameDraft, setRoomNameDraft] = useState("");
  const [memberName, setMemberName] = useState("");
  const [joinedRoom, setJoinedRoom] = useState(false);
  const [roomLoaded, setRoomLoaded] = useState(false);
  const [roomError, setRoomError] = useState("");
  const lastSyncedRoomRef = useRef("");

  const [spinning, setSpinning] = useState(false);
  const [wheelAngle, setWheelAngle] = useState(0);

  const [grinchGame, setGrinchGame] = useState(null);
  const [grinchMyUserId, setGrinchMyUserId] = useState("");
  const [grinchMyRole, setGrinchMyRole] = useState("");
  const [grinchRoleSeen, setGrinchRoleSeen] = useState(false);
  const [grinchVoteSubmitted, setGrinchVoteSubmitted] = useState(false);
  const [grinchError, setGrinchError] = useState("");
  const [grinchBusy, setGrinchBusy] = useState(false);
  const [grinchVote, setGrinchVote] = useState("");
  const [roomCode, setRoomCode] = useState(
    () => new URLSearchParams(window.location.search).get("room")?.toUpperCase() || ""
  );
  const [grinchRules, setGrinchRules] = useState(DEFAULT_GRINCH_RULES);
  const [showRules, setShowRules] = useState(false);
  const [grinchStealTarget, setGrinchStealTarget] = useState("");
  const [grinchSaveTarget, setGrinchSaveTarget] = useState("");

  const [soloPlayerDraft, setSoloPlayerDraft] = useState("");
  const [couplePlayerA, setCouplePlayerA] = useState("");
  const [couplePlayerB, setCouplePlayerB] = useState("");
  const [snakeRolling, setSnakeRolling] = useState(false);
  const [voiceGuideActive, setVoiceGuideActive] = useState("");
  const voiceGuideTokenRef = useRef(0);
  const snakeBotTimerRef = useRef(null);

  const [pollQuestionDraft, setPollQuestionDraft] = useState("");
  const [pollOptionDraft, setPollOptionDraft] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteDate, setNoteDate] = useState("2026-12-25");
  const [previewUnlocked, setPreviewUnlocked] = useState(false);
  const [memoryText, setMemoryText] = useState("");
  const [storyShareBusy, setStoryShareBusy] = useState(false);
  const [storyShareMessage, setStoryShareMessage] = useState("");

  const refreshGrinchState = async (code) => {
    const [{ data: game, error: gameError }, { data: secret, error: secretError }] = await Promise.all([
      supabase.from("grinch_games").select("state").eq("room_id", code).maybeSingle(),
      supabase.from("grinch_player_secrets").select("user_id, role, role_seen, vote_target").eq("room_id", code).maybeSingle(),
    ]);
    if (gameError) throw gameError;
    if (secretError) throw secretError;
    setGrinchGame(game?.state || null);
    if (game?.state?.rules) setGrinchRules({ ...DEFAULT_GRINCH_RULES, ...game.state.rules });
    setGrinchMyUserId(secret?.user_id || "");
    setGrinchMyRole(secret?.role || "");
    setGrinchRoleSeen(Boolean(secret?.role_seen));
    setGrinchVoteSubmitted(Boolean(secret?.vote_target));
  };

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    window.clearTimeout(snakeBotTimerRef.current);
  }, []);

  useEffect(() => {
    const guideIsVisible = tab === "play" && (voiceGuideActive === "snakes" || gameMode === "group");
    if (!voiceGuideActive || guideIsVisible) return;
    voiceGuideTokenRef.current += 1;
    window.speechSynthesis?.cancel();
    setVoiceGuideActive("");
  }, [gameMode, tab, voiceGuideActive]);

  useEffect(() => {
    if (!supabase || !joinedRoom || !roomCode) return undefined;
    const channel = supabase
      .channel(`holiday-room-${roomCode}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomCode}` },
        (payload) => {
          const room = payload.new;
          const remoteData = {
            ...EMPTY_DATA,
            ...room.data,
            roomName: room.name,
            snakeGames: normalizeSnakeGames(room.data?.snakeGames),
          };
          lastSyncedRoomRef.current = JSON.stringify({ name: room.name, data: sharedRoomData(remoteData) });
          setData((prev) => ({
            ...prev,
            ...remoteData,
            participants: prev.participants,
          }));
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomCode}` },
        async () => {
          const { data: members, error } = await supabase
            .from("room_members")
            .select("nickname")
            .eq("room_id", roomCode)
            .order("joined_at", { ascending: true });
          if (error) {
            setRoomError(`Could not refresh the member list: ${error.message}`);
            return;
          }
          const names = members.map((member) => member.nickname);
          setData((prev) => {
            const scores = { ...prev.scores };
            names.forEach((name) => {
              if (scores[name] === undefined) scores[name] = 0;
            });
            return { ...prev, participants: names, scores };
          });
        }
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRoomError(`Realtime connection failed${error?.message ? `: ${error.message}` : "."}`);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [joinedRoom, roomCode]);

  useEffect(() => {
    if (!supabase || !joinedRoom || !roomCode) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        await refreshGrinchState(roomCode);
        if (active) setGrinchError("");
      } catch (error) {
        if (active) {
          setGrinchError(
            `Private Grinch play is not set up. Run supabase/grinch_private_roles.sql in this project's Supabase SQL Editor. (${error.message})`
          );
        }
      }
    };
    void refresh();
    const channel = supabase
      .channel(`holiday-grinch-${roomCode}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "grinch_games", filter: `room_id=eq.${roomCode}` },
        () => void refresh()
      )
      .subscribe((status, error) => {
        if (active && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          setGrinchError(`Grinch realtime connection failed${error?.message ? `: ${error.message}` : "."}`);
        }
      });

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [joinedRoom, roomCode]);

  useEffect(() => {
    if (!supabase || !joinedRoom || !roomLoaded || !roomCode) return;
    const shared = { name: data.roomName, data: sharedRoomData(data) };
    const snapshot = JSON.stringify(shared);
    if (snapshot === lastSyncedRoomRef.current) return;

    lastSyncedRoomRef.current = snapshot;
    supabase
      .from("rooms")
      .update({ name: shared.name, data: shared.data })
      .eq("id", roomCode)
      .then(({ error }) => {
        if (error) {
          lastSyncedRoomRef.current = "";
          setRoomError(`Could not save room changes: ${error.message}`);
        }
      });
  }, [data, joinedRoom, roomLoaded, roomCode]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const players = useMemo(
    () => Array.from(new Set(data.participants.filter((name) => typeof name === "string" && name.trim()))),
    [data.participants]
  );
  const grinchPhase = grinchGame?.phase || "setup";
  const grinchPlayers = Array.isArray(grinchGame?.players) ? grinchGame.players : [];
  const grinchMyPlayer = grinchPlayers.find((player) => player.userId === grinchMyUserId);
  const livingGrinchPlayers = grinchPlayers.filter((player) => player.alive);
  const trees = data.treeProgress || {};
  const winner = data.treeWinner || "";
  const activePlayer = players[data.treeTurn % Math.max(players.length, 1)] || "";
  const canSpinTree = Boolean(activePlayer && memberName === activePlayer);
  const leaderboard = useMemo(
    () => players.map((name) => ({ name, score: data.scores[name] || 0 })).sort((a, b) => b.score - a.score),
    [players, data.scores]
  );
  const snakeGames = normalizeSnakeGames(data.snakeGames);
  const activeSnakeGame = snakeGames[gameMode];
  const activeSnakePlayer = activeSnakeGame?.players?.[activeSnakeGame.turnIndex] || "";
  const snakeControllerName = gameMode === "solo" && !joinedRoom
    ? memberName || soloPlayerDraft.trim() || activeSnakeGame?.players?.[0]
    : memberName;
  const canRollSnake = Boolean(
    activeSnakeGame?.status === "playing"
    && activeSnakePlayer !== SANTA_BOT_NAME
    && snakeControllerName === activeSnakePlayer
  );
  const selectedCouplePlayerA = players.includes(couplePlayerA) ? couplePlayerA : players[0] || "";
  const selectedCouplePlayerB = players.includes(couplePlayerB) && couplePlayerB !== selectedCouplePlayerA
    ? couplePlayerB
    : players.find((name) => name !== selectedCouplePlayerA) || "";

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  const toggleVoiceGuide = (game, text) => {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      notify("Voice guides are not supported in this browser.");
      return;
    }

    if (voiceGuideActive === game) {
      voiceGuideTokenRef.current += 1;
      window.speechSynthesis.cancel();
      setVoiceGuideActive("");
      return;
    }

    window.speechSynthesis.cancel();
    const token = voiceGuideTokenRef.current + 1;
    voiceGuideTokenRef.current = token;
    setVoiceGuideActive(game);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.94;
    utterance.onend = () => {
      if (voiceGuideTokenRef.current === token) setVoiceGuideActive("");
    };
    utterance.onerror = () => {
      if (voiceGuideTokenRef.current === token) setVoiceGuideActive("");
    };
    window.speechSynthesis.speak(utterance);
  };

  const ensureSupabaseUser = async () => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session) return sessionData.session.user;
    const { data: authData, error: authError } = await supabase.auth.signInAnonymously();
    if (authError) throw authError;
    return authData.user;
  };

  const loadRoom = async (code) => {
    const [{ data: room, error: roomError }, { data: members, error: memberError }] = await Promise.all([
      supabase.from("rooms").select("id, name, data").eq("id", code).single(),
      supabase.from("room_members").select("nickname").eq("room_id", code).order("joined_at", { ascending: true }),
    ]);
    if (roomError) throw roomError;
    if (memberError) throw memberError;
    const names = members.map((member) => member.nickname);
    const remoteData = {
      ...EMPTY_DATA,
      ...room.data,
      roomName: room.name,
      participants: names,
      snakeGames: normalizeSnakeGames(room.data?.snakeGames),
    };
    names.forEach((name) => {
      if (remoteData.scores[name] === undefined) remoteData.scores[name] = 0;
    });
    lastSyncedRoomRef.current = JSON.stringify({ name: room.name, data: sharedRoomData(remoteData) });
    setData(remoteData);
    setRoomLoaded(true);
    setJoinedRoom(true);
    setRoomError("");
  };

  const joinRoom = async () => {
    const name = nicknameDraft.trim();
    if (!name || name.length > 32) {
      setRoomError("Enter a name between 1 and 32 characters to join.");
      return;
    }
    if (!supabaseConfigured) {
      setRoomError("Room sharing is not configured yet. Add the Supabase environment variables to use rooms across phones.");
      return;
    }
    if (!roomCode) {
      setRoomError("Open the room invite link before enrolling.");
      return;
    }

    try {
      const user = await ensureSupabaseUser();
      const { data: existing, error: lookupError } = await supabase
        .from("room_members")
        .select("id, nickname")
        .eq("room_id", roomCode)
        .eq("user_id", user.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        const { error } = await supabase
          .from("room_members")
          .update({ nickname: name })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("room_members")
          .insert({ room_id: roomCode, user_id: user.id, nickname: name });
        if (error) throw error;
      }
      setMemberName(name);
      setNicknameDraft(name);
      localStorage.setItem("holiday_member_name", name);
      await loadRoom(roomCode);
    } catch (error) {
      setRoomError(`Could not join this room: ${error.message}`);
    }
  };

  const award = (name, points, reason) => {
    if (!name) return;
    setData((prev) => ({
      ...prev,
      scores: { ...prev.scores, [name]: (prev.scores[name] || 0) + points },
    }));
    if (reason) notify(`${name}: +${points} pts - ${reason}`);
  };

  const createRoom = async () => {
    const nickname = nicknameDraft.trim();
    const roomName = roomNameDraft.trim();
    if (!nickname || nickname.length > 32) {
      setRoomError("Enter your name (up to 32 characters) before creating a room.");
      return;
    }
    if (!roomName) {
      setRoomError("Enter a room name before creating a room.");
      return;
    }
    if (!supabaseConfigured) {
      setRoomError("Room sharing is not configured yet. Add the Supabase environment variables to create a room.");
      return;
    }

    try {
      const user = await ensureSupabaseUser();
      const code = createRoomCode();
      const initialData = { ...EMPTY_DATA, roomName, scores: { [nickname]: 0 } };
      const { error: createError } = await supabase.from("rooms").insert({
        id: code,
        name: roomName,
        data: sharedRoomData(initialData),
        owner_id: user.id,
      });
      if (createError) throw createError;
      const { error: memberError } = await supabase.from("room_members").insert({
        room_id: code,
        user_id: user.id,
        nickname,
      });
      if (memberError) throw memberError;
      setRoomCode(code);
      setMemberName(nickname);
      setRoomNameDraft("");
      setNicknameDraft(nickname);
      localStorage.setItem("holiday_member_name", nickname);
      window.history.replaceState({}, "", `${window.location.pathname}?room=${code}`);
      await loadRoom(code);
    } catch (error) {
      setRoomError(`Could not create the room: ${error.message}`);
    }
  };

  const inviteToRoom = () => {
    if (!roomCode) {
      notify("Create a room first.");
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
    whatsapp(`Join my Holiday Room ${roomCode}: ${url}`);
  };

  const saveRoomName = () => {
    const name = roomNameDraft.trim();
    if (!name || !joinedRoom) return;
    setData((prev) => ({ ...prev, roomName: name }));
    setRoomNameDraft("");
  };

  const saveNickname = async () => {
    const name = nicknameDraft.trim();
    if (!joinedRoom || !name || name.length > 32 || !supabase) {
      setRoomError("Join a room and enter a name between 1 and 32 characters.");
      return;
    }
    try {
      const user = await ensureSupabaseUser();
      const { error } = await supabase
        .from("room_members")
        .update({ nickname: name })
        .eq("room_id", roomCode)
        .eq("user_id", user.id);
      if (error) throw error;
      setData((prev) => {
        const scores = { ...prev.scores, [name]: prev.scores[name] ?? prev.scores[memberName] ?? 0 };
        if (memberName !== name) delete scores[memberName];
        return { ...prev, scores };
      });
      setMemberName(name);
      setNicknameDraft(name);
      localStorage.setItem("holiday_member_name", name);
      setRoomError("");
    } catch (error) {
      setRoomError(`Could not update your name: ${error.message}`);
    }
  };

  const spin = () => {
    if (spinning || winner || !activePlayer) return;
    if (memberName !== activePlayer) {
      notify(`It's ${activePlayer}'s turn. Only they can spin.`);
      return;
    }
    const slices = [1, 2, null, 3, 4, 5, null, 6];
    const sliceIndex = Math.floor(Math.random() * slices.length);
    const outcome = slices[sliceIndex];
    const sliceCenter = sliceIndex * 45 + 22.5;
    const turnToPointer = (360 - sliceCenter - (wheelAngle % 360) + 360) % 360;
    setSpinning(true);
    setWheelAngle(wheelAngle + 1440 + turnToPointer);
    window.setTimeout(() => {
      setSpinning(false);
      if (outcome === null) {
        setData((prev) => ({ ...prev, treeTurn: (prev.treeTurn + 1) % players.length }));
        notify("No Gift! Turn passes.");
        return;
      }
      const playerTree = trees[activePlayer] || [];
      if (playerTree.includes(outcome)) {
        setData((prev) => ({ ...prev, treeTurn: (prev.treeTurn + 1) % players.length }));
        notify(`Already have ornament #${outcome}.`);
        return;
      }
      const next = [...playerTree, outcome];
      const won = next.length === 6;
      setData((prev) => ({
        ...prev,
        treeTurn: (prev.treeTurn + 1) % players.length,
        treeProgress: { ...prev.treeProgress, [activePlayer]: next },
        treeWinner: won ? activePlayer : prev.treeWinner,
        scores: {
          ...prev.scores,
          [activePlayer]: (prev.scores[activePlayer] || 0) + 10 + (won ? 50 : 0),
        },
      }));
      notify(won ? `${activePlayer} wins the tree race!` : `${activePlayer}: filled ornament #${outcome}`);
    }, 1450);
  };

  const resetRace = () => {
    setData((prev) => ({ ...prev, treeProgress: {}, treeTurn: 0, treeWinner: "" }));
    setWheelAngle(0);
  };

  const startGrinch = async () => {
    if (!joinedRoom || !roomCode || !supabase) {
      setGrinchError("Join a shared room before starting a private Grinch game.");
      return;
    }
    if (players.length < 4) {
      setGrinchError("Add at least 4 enrolled players before starting.");
      return;
    }
    setGrinchBusy(true);
    setGrinchError("");
    try {
      const { data: state, error } = await supabase.rpc("start_grinch_game", {
        target_room: roomCode,
        game_rules: grinchRules,
      });
      if (error) throw error;
      setGrinchGame(state);
      setGrinchMyRole("");
      setGrinchRoleSeen(false);
      setGrinchVoteSubmitted(false);
      setGrinchStealTarget("");
      setGrinchSaveTarget("");
      setGrinchVote("");
      await refreshGrinchState(roomCode);
    } catch (error) {
      setGrinchError(`Could not start the Grinch game: ${error.message}`);
    } finally {
      setGrinchBusy(false);
    }
  };

  const runGrinchAction = async (functionName, targetUser) => {
    if (!supabase || !roomCode) return;
    setGrinchBusy(true);
    setGrinchError("");
    try {
      const args = { target_room: roomCode };
      if (targetUser) args.target_user = targetUser;
      const { data: state, error } = await supabase.rpc(functionName, args);
      if (error) throw error;
      setGrinchGame(state);
      if (functionName === "acknowledge_grinch_role") setGrinchRoleSeen(true);
      if (functionName === "submit_grinch_vote") {
        setGrinchVoteSubmitted(true);
        setGrinchVote("");
      }
    } catch (error) {
      setGrinchError(`Could not complete that Grinch action: ${error.message}`);
    } finally {
      setGrinchBusy(false);
    }
  };

  const startSnakeRace = () => {
    let gamePlayers = players;
    if (gameMode === "solo") {
      const soloName = memberName || soloPlayerDraft.trim();
      if (!soloName) {
        notify("Enter your name to start a solo race.");
        return;
      }
      if (joinedRoom && memberName !== soloName) {
        notify("Use your enrolled room name to play Solo.");
        return;
      }
      gamePlayers = [soloName, SANTA_BOT_NAME];
    } else if (gameMode === "couples") {
      if (!selectedCouplePlayerA || !selectedCouplePlayerB) {
        notify("Enroll two different players to start a couples race.");
        return;
      }
      gamePlayers = [selectedCouplePlayerA, selectedCouplePlayerB];
      setCouplePlayerA(selectedCouplePlayerA);
      setCouplePlayerB(selectedCouplePlayerB);
    } else if (gamePlayers.length < 2) {
      notify("Enroll at least two players to start a group race.");
      return;
    }
    const game = {
      players: gamePlayers,
      positions: Object.fromEntries(gamePlayers.map((name) => [name, 0])),
      turnIndex: 0,
      lastRoll: null,
      lastEvent: "The race is ready. Roll the dice!",
      status: "playing",
      winner: "",
    };
    setData((prev) => ({
      ...prev,
      snakeGames: { ...normalizeSnakeGames(prev.snakeGames), [gameMode]: game },
    }));
  };

  const saveSnakeGame = (game, mode = gameMode) => {
    setData((prev) => ({
      ...prev,
      scores: game.status === "finished" && game.winner !== SANTA_BOT_NAME && players.includes(game.winner)
        ? { ...prev.scores, [game.winner]: (prev.scores[game.winner] || 0) + 50 }
        : prev.scores,
      snakeGames: { ...normalizeSnakeGames(prev.snakeGames), [mode]: game },
    }));
  };

  const finishSantaBotTurn = (pendingGame) => {
    const botTurn = rollSnakePlayer(pendingGame, SANTA_BOT_NAME);
    const botGame = {
      ...botTurn.game,
      turnIndex: 0,
      botPending: false,
      lastEvent: `${pendingGame.lastEvent.replace(" Santa Bot is thinking...", "")} ${botTurn.event}`,
    };
    saveSnakeGame(botGame, "solo");
    setSnakeRolling(true);
    window.setTimeout(() => setSnakeRolling(false), 650);
    if (botTurn.won) notify("Santa Bot reached the tree first. Try again!");
  };

  useEffect(() => {
    if (
      gameMode !== "solo"
      || activeSnakeGame?.status !== "playing"
      || !activeSnakeGame.botPending
      || snakeControllerName !== activeSnakeGame.players[0]
      || snakeBotTimerRef.current !== null
    ) return undefined;

    const pendingGame = activeSnakeGame;
    snakeBotTimerRef.current = window.setTimeout(() => {
      snakeBotTimerRef.current = null;
      finishSantaBotTurn(pendingGame);
    }, 1200);
    return () => {
      window.clearTimeout(snakeBotTimerRef.current);
      snakeBotTimerRef.current = null;
    };
  }, [activeSnakeGame, gameMode, snakeControllerName]);

  const rollSnakeDice = () => {
    if (!activeSnakeGame || activeSnakeGame.status !== "playing" || snakeRolling) return;
    const currentPlayer = activeSnakeGame.players[activeSnakeGame.turnIndex];
    if (!canRollSnake) {
      notify(`It's ${currentPlayer}'s turn. Roll from that player's enrolled phone.`);
      return;
    }

    const playerTurn = rollSnakePlayer(activeSnakeGame, currentPlayer);
    let updatedGame = playerTurn.game;

    if (gameMode === "solo" && !playerTurn.won) {
      const botPendingGame = {
        ...playerTurn.game,
        turnIndex: 1,
        botPending: true,
        lastEvent: `${playerTurn.event} Santa Bot is thinking...`,
      };
      saveSnakeGame(botPendingGame, "solo");
      setSnakeRolling(true);
      window.setTimeout(() => setSnakeRolling(false), 650);
      return;
    }

    if (!playerTurn.won) {
      updatedGame = {
        ...updatedGame,
        turnIndex: (activeSnakeGame.turnIndex + 1) % activeSnakeGame.players.length,
      };
    }
    saveSnakeGame(updatedGame);
    setSnakeRolling(true);
    window.setTimeout(() => setSnakeRolling(false), 650);
    if (playerTurn.won) {
      notify(players.includes(updatedGame.winner)
        ? `${updatedGame.winner} wins the race and earns 50 points!`
        : `${updatedGame.winner} wins the race! Join a room to save leaderboard points.`);
    }
  };

  const addPollOption = () => {
    const label = pollOptionDraft.trim();
    if (!label) return;
    setData((prev) => ({
      ...prev,
      pollOptions: [...prev.pollOptions, { id: `p_${Date.now()}`, label, votes: 0 }],
    }));
    setPollOptionDraft("");
  };

  const votePoll = (id) => {
    setData((prev) => {
      if (prev.myVote === id) return prev;
      return {
        ...prev,
        myVote: id,
        pollOptions: prev.pollOptions.map((option) => {
          if (option.id === prev.myVote) return { ...option, votes: Math.max(0, option.votes - 1) };
          if (option.id === id) return { ...option, votes: option.votes + 1 };
          return option;
        }),
      };
    });
  };

  const generateSanta = () => {
    if (players.length < 2) {
      notify("Add at least 2 participants.");
      return;
    }
    const receivers = [...players];
    for (let i = receivers.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [receivers[i], receivers[j]] = [receivers[j], receivers[i]];
    }
    if (receivers.some((name, index) => name === players[index])) {
      receivers.push(receivers.shift());
    }
    setData((prev) => ({
      ...prev,
      santaMatches: players.map((giver, index) => ({ id: `s_${Date.now()}_${index}`, giver, receiver: receivers[index] })),
    }));
  };

  const addNote = () => {
    if (!noteText.trim()) return;
    setData((prev) => ({
      ...prev,
      notes: [{ id: `n_${Date.now()}`, author: memberName || "Guest", text: noteText.trim(), unlockDate: noteDate }, ...prev.notes],
    }));
    setNoteText("");
  };

  const addMemory = () => {
    if (!memoryText.trim()) return;
    setData((prev) => ({
      ...prev,
      memories: [{ id: `m_${Date.now()}`, caption: memoryText.trim(), author: memberName || "Guest", date: "Today" }, ...prev.memories],
    }));
    setMemoryText("");
  };

  const countdown = useMemo(() => {
    const christmas = new Date("2026-12-25T00:00:00+05:30");
    const newYear = new Date("2027-01-01T00:00:00+05:30");
    const target = now < christmas.getTime() ? christmas : newYear;
    const diff = Math.max(0, target.getTime() - now);
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff / 3600000) % 24),
      mins: Math.floor((diff / 60000) % 60),
      secs: Math.floor((diff / 1000) % 60),
    };
  }, [now]);

  const shareStoryStatus = async () => {
    if (!navigator.share) {
      setStoryShareMessage(
        "Image sharing is unavailable in this browser. Open the preview on your phone to share it to WhatsApp Status."
      );
      whatsapp(
        `🎄 ${data.roomName || "Holiday Room"} countdown: ${countdown.days} days and ${countdown.hours} hours until the holidays!`
      );
      return;
    }

    setStoryShareBusy(true);
    setStoryShareMessage("");
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setStoryShareBusy(false);
      setStoryShareMessage("Could not create the story image in this browser.");
      return;
    }

    const gradient = ctx.createLinearGradient(0, 0, 720, 1280);
    gradient.addColorStop(0, "#102b25");
    gradient.addColorStop(0.52, "#17634b");
    gradient.addColorStop(1, "#0b2728");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 720, 1280);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.beginPath();
    ctx.arc(620, 160, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, 1040, 220, 0, Math.PI * 2);
    ctx.fill();
    [60, 170, 590, 660].forEach((x, index) => {
      ctx.fillStyle = index % 2 ? "#f5cb70" : "#f5f0d8";
      ctx.beginPath();
      ctx.arc(x, 100 + ((index * 113) % 1060), 5 + (index % 3) * 2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "#f6d98b";
    ctx.font = "700 22px sans-serif";
    ctx.fillText("A LITTLE HOLIDAY MAGIC", 360, 180);
    ctx.fillStyle = "#fffdf3";
    ctx.font = "800 48px sans-serif";
    ctx.fillText(data.roomName || "Holiday Room", 360, 250, 580);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = "500 22px sans-serif";
    ctx.fillText("THE COUNTDOWN IS ON", 360, 355);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 74px sans-serif";
    ctx.fillText(
      `${countdown.days} : ${String(countdown.hours).padStart(2, "0")} : ${String(countdown.mins).padStart(2, "0")}`,
      360,
      450
    );
    ctx.fillStyle = "#f6d98b";
    ctx.font = "600 18px sans-serif";
    ctx.fillText("DAYS                         HOURS                         MINUTES", 360, 490);
    ctx.fillStyle = "rgba(255,255,255,0.11)";
    ctx.beginPath();
    ctx.roundRect(68, 570, 584, 490, 28);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.fillStyle = "#f6d98b";
    ctx.font = "700 19px sans-serif";
    ctx.fillText("ROOM LEADERBOARD", 104, 625);
    const rows = leaderboard.slice(0, 5);
    if (!rows.length) {
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.font = "500 20px sans-serif";
      ctx.fillText("Your friends will appear here", 104, 700);
    }
    rows.forEach((row, index) => {
      const y = 690 + index * 68;
      ctx.fillStyle = index === 0 ? "#f6d98b" : "#ffffff";
      ctx.font = index === 0 ? "700 25px sans-serif" : "500 23px sans-serif";
      ctx.fillText(`${index + 1}.  ${row.name}`, 104, y);
      ctx.textAlign = "right";
      ctx.fillText(`${row.score} pts`, 612, y);
      ctx.textAlign = "left";
    });
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 22px sans-serif";
    ctx.fillText("MAKE A MEMORY THIS CHRISTMAS", 360, 1150);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "500 17px sans-serif";
    ctx.fillText("Share the cheer • Play together", 360, 1190);

    try {
      const image = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Story image encoding returned no image."));
        }, "image/png");
      });
      const file = new File([image], "holiday-room-status.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: data.roomName || "Holiday Room",
          text: "Choose WhatsApp, then share to My Status.",
        });
        setStoryShareMessage("Choose WhatsApp in the share menu, then select My Status.");
      } else {
        setStoryShareMessage(
          "This browser cannot share images from the page. Open this page on your phone and try again."
        );
        whatsapp(
          `🎄 ${data.roomName || "Holiday Room"} countdown: ${countdown.days} days and ${countdown.hours} hours until the holidays!`
        );
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Could not share the story image:", error);
        setStoryShareMessage("Could not open the share menu. Please try again.");
      }
    } finally {
      setStoryShareBusy(false);
    }
  };

  return (
    <div className="app-shell min-h-screen bg-slate-50 text-slate-900">
      <div className="snow-layer" aria-hidden="true">
        {Array.from({ length: 14 }, (_, index) => (
          <span
            key={index}
            style={{
              left: `${(index * 19 + 7) % 98}%`,
              width: `${4 + (index % 3) * 2}px`,
              height: `${4 + (index % 3) * 2}px`,
              animationDuration: `${8 + (index % 5) * 1.5}s`,
              animationDelay: `${index * -0.8}s`,
            }}
          />
        ))}
      </div>
      {toast && (
        <div key={toast} className="toast-pop fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}
      {winner && (
        <div key={winner} className="confetti-layer" aria-hidden="true">
          {Array.from({ length: 24 }, (_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 17 + 3) % 96}%`,
                animationDelay: `${index * 28}ms`,
                backgroundColor: `hsl(${index * 49}, 78%, 56%)`,
              }}
            />
          ))}
        </div>
      )}
      <div className="holiday-banner" aria-label="Holiday gathering">
        <span className="holiday-banner-kicker">A LITTLE HOLIDAY MAGIC</span>
        <p><span aria-hidden="true">✦</span> Gather round, let the fun begin <span aria-hidden="true">✦</span></p>
      </div>
      <div className="app-content mx-auto max-w-md space-y-3 px-4 pb-12 pt-4">
        <header className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50">
              <Snowflake className="h-5 w-5 text-red-600" />
            </div>
            <div>
              <h1 className="text-base font-black">{data.roomName || "Holiday Room"}</h1>
              <p className="text-[11px] font-bold text-green-600">Play • Plan • Count Down</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {joinedRoom && (
              <button onClick={inviteToRoom} className="flex items-center gap-1 rounded-xl bg-green-600 px-2.5 py-2 text-[10px] font-extrabold text-white">
                <Share2 className="h-3.5 w-3.5" /> Invite
              </button>
            )}
          </div>
        </header>

        {!joinedRoom ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <h2 className="text-sm font-black">{roomCode ? `Join room ${roomCode}` : "Create a shared room"}</h2>
            <p className="mt-1 text-[11px] text-slate-600">
              {roomCode ? "Choose your name to enroll. Room members are added when they join the invite link." : "Create a room, then invite members to enroll from their own phones."}
            </p>
            <input
              value={nicknameDraft}
              onChange={(event) => setNicknameDraft(event.target.value)}
              placeholder="Your name"
              maxLength={32}
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            {roomCode ? (
              <button onClick={joinRoom} className="mt-2 w-full rounded-xl bg-green-600 py-2.5 text-xs font-black text-white">
                Join Room
              </button>
            ) : (
              <>
                <input
                  value={roomNameDraft}
                  onChange={(event) => setRoomNameDraft(event.target.value)}
                  placeholder="Room name"
                  className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <button onClick={createRoom} className="mt-2 w-full rounded-xl bg-slate-900 py-2.5 text-xs font-black text-white">
                  Create Room
                </button>
              </>
            )}
            {!supabaseConfigured && (
              <p className="mt-2 rounded-xl bg-amber-50 p-2 text-[10px] font-semibold text-amber-800">
                Supabase setup is required for rooms across phones. See the project README.
              </p>
            )}
            {roomError && <p role="alert" className="mt-2 rounded-xl bg-red-50 p-2 text-[10px] font-semibold text-red-700">{roomError}</p>}
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">Room code</p>
                <p className="text-sm font-black tracking-widest">{roomCode}</p>
              </div>
              <p className="text-xs font-bold text-green-700">Enrolled as {memberName}</p>
            </div>
            <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
              <input value={roomNameDraft} onChange={(event) => setRoomNameDraft(event.target.value)} placeholder={data.roomName} className="min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <button onClick={saveRoomName} className="rounded-xl bg-slate-900 px-3 text-xs font-black text-white">Save Room</button>
            </div>
            <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
              <input value={nicknameDraft} onChange={(event) => setNicknameDraft(event.target.value)} placeholder="Your name" maxLength={32} className="min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <button onClick={saveNickname} className="rounded-xl bg-green-600 px-3 text-xs font-black text-white">Update Name</button>
            </div>
            {roomError && <p role="alert" className="mt-2 rounded-xl bg-red-50 p-2 text-[10px] font-semibold text-red-700">{roomError}</p>}
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-slate-700">Online &amp; Scoreboard</span>
            <Trophy className="h-4 w-4 text-amber-500" />
          </div>
          {leaderboard.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">Create a room or enroll from an invite link to start the scoreboard.</p>
          ) : (
            <div className="mt-2 space-y-1">
              {leaderboard.map((row) => (
                <div key={row.name} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                  <span className="font-bold">{row.name}</span>
                  <span className="font-black">{row.score} pts</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <nav className="grid grid-cols-3 gap-2">
          {[
            ["play", "Play"],
            ["plan", "Plan"],
            ["capsule", "Capsule"],
          ].map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`rounded-xl border py-2 text-xs font-black ${tab === id ? "border-red-600 bg-red-50 text-red-700" : "border-slate-200 bg-white"}`}>
              {label}
            </button>
          ))}
        </nav>

        {tab === "play" && (
          <main className="space-y-3">
            <nav aria-label="Game modes" className="grid grid-cols-3 gap-2">
              {[
                ["group", "Group"],
                ["solo", "Solo"],
                ["couples", "Couples"],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={gameMode === mode}
                  onClick={() => setGameMode(mode)}
                  className={`rounded-xl border py-2 text-xs font-black ${gameMode === mode ? "border-red-600 bg-red-50 text-red-700" : "border-slate-200 bg-white"}`}
                >
                  {label}
                </button>
              ))}
            </nav>

            {gameMode === "group" && (
              <>
            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-black"><Gift className="h-4 w-4 text-red-600" /> Spin-to-Fill Tree</h2>
                <div className="flex items-center gap-2">
                  <GameVoiceButton
                    active={voiceGuideActive === "tree"}
                    label="tree game"
                    onClick={() => toggleVoiceGuide("tree", GAME_VOICE_GUIDES.tree)}
                  />
                  <button onClick={resetRace} aria-label="Reset tree race" className="text-slate-500"><RotateCcw className="h-4 w-4" /></button>
                </div>
              </div>
              {winner ? (
                <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-center">
                  <Crown className="mx-auto h-7 w-7 text-amber-500" />
                  <p className="mt-1 text-sm font-black">{winner} wins!</p>
                </div>
              ) : (
                <div className="mt-3 rounded-2xl bg-sky-50 p-3 text-center">
                  <p className="text-xs text-slate-500">
                    {activePlayer
                      ? memberName === activePlayer
                        ? `Your turn, ${activePlayer}`
                        : `${activePlayer} is up; only they can spin`
                      : "Join a room to start the tree race"}
                  </p>
                  <div className="mt-3 grid grid-cols-[1fr_1.15fr] items-center gap-3">
                    <div className="wheel-wrap mx-auto">
                      <span className="wheel-pointer" aria-hidden="true" />
                      <div
                        className={`holiday-wheel relative h-32 w-32 rounded-full border-[8px] border-white shadow-lg ${spinning ? "wheel-spinning" : ""}`}
                        style={{
                          background:
                            "conic-gradient(#dc2626 0deg 45deg,#16a34a 45deg 90deg,#475569 90deg 135deg,#d97706 135deg 180deg,#dc2626 180deg 225deg,#16a34a 225deg 270deg,#475569 270deg 315deg,#d97706 315deg 360deg)",
                          transform: `rotate(${wheelAngle}deg)`,
                          transition: "transform 1.4s cubic-bezier(.12,.75,.18,1)",
                        }}
                        aria-label="Spin-to-fill gift wheel"
                      >
                        {[1, 2, "No", 3, 4, 5, "No", 6].map((label, index) => (
                          <span
                            key={`${label}-${index}`}
                            className="absolute left-1/2 top-1/2 text-[9px] font-black text-white"
                            style={{
                              transform: `rotate(${index * 45 + 22.5}deg) translateY(-45px) rotate(-${index * 45 + 22.5}deg) translate(-50%, -50%)`,
                            }}
                          >
                            {label}
                          </span>
                        ))}
                        <div className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-amber-400" />
                      </div>
                    </div>
                    <svg viewBox="0 0 200 210" className="mx-auto h-40 w-36" role="img" aria-label="Christmas tree ornament progress">
                      <path d="M100 12 L42 78 H70 L28 134 H62 L18 188 H182 L138 134 H172 L130 78 H158 Z" fill="#15803d" stroke="#166534" strokeWidth="4" />
                      <path d="M92 188 H108 V205 H92 Z" fill="#92400e" />
                      {[
                        [100, 66, 1],
                        [76, 104, 2],
                        [124, 104, 3],
                        [56, 148, 4],
                        [100, 144, 5],
                        [144, 148, 6],
                      ].map(([x, y, number]) => (
                        <circle
                          key={number}
                          cx={x}
                          cy={y}
                          r="9"
                          fill={(trees[activePlayer] || []).includes(number) ? ["#dc2626", "#eab308", "#0284c7", "#16a34a", "#ec4899", "#f97316"][number - 1] : "#d1fae5"}
                          stroke="#ffffff"
                          strokeWidth="3"
                        />
                      ))}
                      <path d="M100 0 L106 14 L121 15 L110 25 L113 40 L100 32 L87 40 L90 25 L79 15 L94 14 Z" fill="#facc15" stroke="#eab308" />
                    </svg>
                  </div>
                  <button onClick={spin} disabled={spinning || !canSpinTree} className="mt-3 w-full rounded-2xl bg-red-600 py-3 text-sm font-black text-white disabled:opacity-50">
                    {spinning ? "Spinning..." : memberName === activePlayer ? "Spin the Gift Wheel" : `Waiting for ${activePlayer || "a room member"}`}
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-black"><Shield className="h-4 w-4 text-green-600" /> Who&apos;s the Grinch?</h2>
                <div className="flex items-center gap-2">
                  <GameVoiceButton
                    active={voiceGuideActive === "grinch"}
                    label="Grinch game"
                    onClick={() => toggleVoiceGuide("grinch", GAME_VOICE_GUIDES.grinch)}
                  />
                  <button onClick={() => setShowRules((value) => !value)} className="text-[10px] font-black text-slate-600">
                    {showRules ? "Hide Rules" : "Point Rules"}
                  </button>
                </div>
              </div>
              {showRules && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    ["grinchSurvive", "Grinch survives"],
                    ["grinchSteal", "Gift stolen"],
                    ["santaSave", "Santa saves"],
                    ["correctVote", "Correct vote"],
                    ["memberWinBonus", "Member win"],
                    ["wrongVotePenalty", "Wrong vote"],
                  ].map(([key, label]) => (
                    <label key={key} className="rounded-xl border border-slate-200 px-2 py-1.5 text-[10px] font-bold">
                      {label}
                      <input
                        type="number"
                        value={grinchRules[key]}
                        onChange={(event) => setGrinchRules((prev) => ({ ...prev, [key]: Number(event.target.value) || 0 }))}
                        min="0"
                        max="10000"
                        disabled={grinchPhase !== "setup" && grinchPhase !== "result"}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}
              {grinchError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-2 text-[10px] font-semibold text-red-700">{grinchError}</p>}
              {grinchMyRole && grinchPhase !== "setup" && (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                  Your private role on this phone: {grinchMyRole}
                </p>
              )}
              {(grinchPhase === "setup" || grinchPhase === "result") && (
                <button
                  onClick={startGrinch}
                  disabled={grinchBusy || !joinedRoom}
                  className="mt-3 w-full rounded-xl bg-slate-900 py-2.5 text-xs font-black text-white disabled:opacity-50"
                >
                  {grinchBusy ? "Starting..." : grinchPhase === "result" ? "Start New Game" : "Assign Private Roles"}
                </button>
              )}
              {grinchPhase === "reveal" && (
                <div className="mt-3 space-y-3 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50 p-4 text-center">
                  {!grinchMyRole ? (
                    <p className="text-xs font-bold text-sky-800">Waiting for your private role from the room...</p>
                  ) : grinchRoleSeen ? (
                    <p className="text-xs font-bold text-sky-800">Your role is confirmed. Waiting for the other members.</p>
                  ) : (
                    <>
                      <p className="text-[10px] font-black uppercase text-sky-700">Only your enrolled phone can see this role.</p>
                      <div className={`rounded-2xl py-5 text-2xl font-black ${grinchMyRole === "Grinch" ? "bg-red-600 text-white" : grinchMyRole === "Santa" ? "bg-sky-600 text-white" : "bg-green-600 text-white"}`}>
                        {grinchMyRole}
                      </div>
                      <button
                        onClick={() => runGrinchAction("acknowledge_grinch_role")}
                        disabled={grinchBusy}
                        className="w-full rounded-xl bg-slate-900 py-2 text-xs font-black text-white disabled:opacity-50"
                      >
                        I&apos;ve Seen My Role
                      </button>
                    </>
                  )}
                </div>
              )}
              {grinchPhase === "grinch_turn" && (
                <div className="mt-3 space-y-2 rounded-xl bg-red-50 p-3">
                  {grinchMyRole !== "Grinch" ? (
                    <p className="text-xs font-bold text-red-800">The Grinch is choosing a gift. Their identity stays secret.</p>
                  ) : !grinchMyPlayer?.alive ? (
                    <p className="text-xs font-bold text-red-800">You are out of this round.</p>
                  ) : (
                    <>
                      <p className="text-xs font-black text-red-700">Choose a gift to steal. The owner stays secret.</p>
                      <select value={grinchStealTarget} onChange={(event) => setGrinchStealTarget(event.target.value)} className="w-full rounded-xl border border-red-200 px-3 py-2 text-xs">
                        <option value="">Choose a gift to steal</option>
                        {livingGrinchPlayers.filter((player) => player.userId !== grinchMyUserId).map((player) => <option key={player.userId} value={player.userId}>{player.name}&apos;s gift</option>)}
                      </select>
                      <button
                        onClick={() => runGrinchAction("steal_grinch_gift", grinchStealTarget)}
                        disabled={!grinchStealTarget || grinchBusy}
                        className="w-full rounded-xl bg-red-600 py-2 text-xs font-black text-white disabled:opacity-50"
                      >
                        Steal Gift
                      </button>
                    </>
                  )}
                </div>
              )}
              {grinchPhase === "santa_turn" && (
                <div className="mt-3 space-y-2 rounded-xl bg-sky-50 p-3">
                  {grinchMyRole !== "Santa" ? (
                    <p className="text-xs font-bold text-sky-800">Santa is choosing someone to save. The stolen gift stays hidden.</p>
                  ) : !grinchMyPlayer?.alive ? (
                    <p className="text-xs font-bold text-sky-800">You are out of this round.</p>
                  ) : (
                    <>
                      <p className="text-xs font-black text-sky-700">Choose who you think lost a gift.</p>
                      <select value={grinchSaveTarget} onChange={(event) => setGrinchSaveTarget(event.target.value)} className="w-full rounded-xl border border-sky-200 px-3 py-2 text-xs">
                        <option value="">Choose someone to save</option>
                        {livingGrinchPlayers.map((player) => <option key={player.userId} value={player.userId}>{player.name}</option>)}
                      </select>
                      <button
                        onClick={() => runGrinchAction("save_grinch_gift", grinchSaveTarget)}
                        disabled={!grinchSaveTarget || grinchBusy}
                        className="w-full rounded-xl bg-sky-600 py-2 text-xs font-black text-white disabled:opacity-50"
                      >
                        Save This Member
                      </button>
                    </>
                  )}
                </div>
              )}
              {grinchPhase === "vote" && (
                <div className="mt-3 space-y-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                  {!grinchMyPlayer?.alive ? (
                    <p className="text-xs font-bold text-slate-600">You are out of this round and cannot vote.</p>
                  ) : grinchVoteSubmitted ? (
                    <p className="text-xs font-bold text-slate-700">Your private vote is locked. Waiting for the other members.</p>
                  ) : (
                    <>
                      <p className="text-[10px] font-black uppercase text-slate-600">Cast your private vote from your own phone.</p>
                      <select value={grinchVote} onChange={(event) => setGrinchVote(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
                        <option value="">Choose the Grinch</option>
                        {livingGrinchPlayers.filter((player) => player.userId !== grinchMyUserId).map((player) => <option key={player.userId} value={player.userId}>{player.name}</option>)}
                      </select>
                      <button
                        onClick={() => runGrinchAction("submit_grinch_vote", grinchVote)}
                        disabled={!grinchVote || grinchBusy}
                        className="w-full rounded-xl bg-red-600 py-2 text-xs font-black text-white disabled:opacity-50"
                      >
                        Lock My Vote
                      </button>
                    </>
                  )}
                </div>
              )}
              {grinchPhase === "result" && (
                <div className="mt-3 space-y-3">
                  <div className={`rounded-2xl p-3 text-xs font-black ${grinchGame?.result?.caughtGrinch ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                    {grinchGame?.result?.caughtGrinch
                      ? "Members win - the Grinch was caught!"
                      : grinchGame?.result?.suspects?.length > 1
                      ? "Tie vote - the Grinch survives!"
                      : "The Grinch survives!"}
                    {` The Grinch was ${grinchGame?.result?.grinchName || "revealed"}!`}
                    {grinchGame?.result?.wrongVoteTarget && ` Wrongly voted out: ${grinchGame.result.wrongVoteTarget}`}
                    {grinchGame?.result?.stolenTarget && ` Stolen gift: ${grinchGame.result.stolenTarget}${grinchGame.result.saved ? " - saved by Santa" : " - gift lost"}`}
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-2">
                    <p className="mb-2 text-[10px] font-black uppercase text-slate-500">Point Table - Round {grinchGame?.round || 1}</p>
                    {[...grinchPlayers]
                      .sort((a, b) => b.points - a.points)
                      .map((player) => (
                        <div key={player.userId} className="flex justify-between border-t border-slate-100 py-1.5 text-xs">
                          <span className={player.alive ? "font-bold" : "text-slate-400 line-through"}>{player.name}</span>
                          <b>{player.points} pts</b>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </section>
              </>
            )}

            <section className="overflow-hidden rounded-3xl border border-green-200 bg-gradient-to-br from-green-50 via-white to-red-50 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-red-600">🎄 Holiday board game</p>
                  <h2 className="mt-1 text-base font-black text-green-900">Santa&apos;s Snakes &amp; Ladders</h2>
                  <p className="mt-1 text-[10px] text-slate-600">
                    {gameMode === "group"
                      ? "Race with everyone enrolled in the room."
                      : gameMode === "solo"
                      ? "Race to the tree on your own."
                      : "Choose two room members and race together."}
                    {" "}Room races sync across members&apos; phones.
                  </p>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <GameVoiceButton
                    active={voiceGuideActive === "snakes"}
                    label="Snakes and Ladders"
                    onClick={() => toggleVoiceGuide("snakes", GAME_VOICE_GUIDES.snakes)}
                  />
                  <span className="text-2xl" aria-hidden="true">🎅</span>
                </div>
              </div>

              {(!activeSnakeGame || activeSnakeGame.status === "finished") && (
                <div className="mt-3 space-y-2">
                  {gameMode === "solo" && (
                    memberName ? (
                      <p className="rounded-xl bg-white/80 px-3 py-2 text-xs font-bold text-slate-700">Playing as {memberName}</p>
                    ) : (
                      <label className="block text-[10px] font-bold text-slate-600">
                        Your name
                        <input
                          value={soloPlayerDraft}
                          onChange={(event) => setSoloPlayerDraft(event.target.value)}
                          maxLength={32}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          placeholder="Enter your name"
                        />
                      </label>
                    )
                  )}
                  {gameMode === "couples" && (
                    players.length < 2 ? (
                      <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">Enroll at least two people in this room first.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[10px] font-bold text-slate-600">
                          Player one
                          <select value={selectedCouplePlayerA} onChange={(event) => setCouplePlayerA(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                            {players.map((name) => <option key={name} value={name}>{name}</option>)}
                          </select>
                        </label>
                        <label className="text-[10px] font-bold text-slate-600">
                          Player two
                          <select value={selectedCouplePlayerB} onChange={(event) => setCouplePlayerB(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                            {players.filter((name) => name !== selectedCouplePlayerA).map((name) => <option key={name} value={name}>{name}</option>)}
                          </select>
                        </label>
                      </div>
                    )
                  )}
                  {gameMode === "group" && players.length < 2 && (
                    <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">Enroll at least two people to start a group race.</p>
                  )}
                  {activeSnakeGame?.status === "finished" && (
                    <p className="rounded-xl bg-amber-100 p-3 text-center text-sm font-black text-amber-900">
                      🏆 {activeSnakeGame.winner} reached the Christmas tree!
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={startSnakeRace}
                    disabled={(gameMode === "group" || gameMode === "couples") && players.length < 2 || gameMode === "solo" && !memberName && !soloPlayerDraft.trim()}
                    className="w-full rounded-xl bg-red-600 py-2.5 text-xs font-black text-white disabled:opacity-50"
                  >
                    {activeSnakeGame?.status === "finished" ? "Race Again" : "Start the Race"}
                  </button>
                </div>
              )}

              {activeSnakeGame?.players?.length > 0 && (
                <div className="mt-4">
                  <div className="snake-board grid grid-cols-10 overflow-hidden rounded-xl border-4 border-amber-700 shadow-inner" aria-label="Snakes and ladders game board">
                    {SNAKE_BOARD_TILES.map((tile) => {
                      const ladder = SNAKE_LADDERS.ladders[tile];
                      const snake = SNAKE_LADDERS.snakes[tile];
                      const playersOnTile = activeSnakeGame.players
                        .map((name, index) => ({ name, index }))
                        .filter(({ name }) => activeSnakeGame.positions[name] === tile);
                      const cellTheme = ladder
                        ? "bg-amber-100 text-amber-900"
                        : snake
                        ? "bg-red-100 text-red-900"
                        : tile % 2 === 0
                        ? "bg-green-50 text-green-900"
                        : "bg-white text-slate-700";
                      return (
                        <div
                          key={tile}
                          title={ladder ? `Ladder: climb to ${ladder}` : snake ? `Snake: slide to ${snake}` : `Tile ${tile}`}
                          aria-label={ladder ? `Tile ${tile}, ladder to ${ladder}` : snake ? `Tile ${tile}, snake to ${snake}` : `Tile ${tile}`}
                          className={`snake-tile relative flex aspect-square min-w-0 flex-col items-center justify-between border border-green-200/70 p-0.5 font-black ${ladder ? "snake-ladder-tile" : snake ? "snake-snake-tile" : tile === 1 ? "snake-start-tile" : tile === 100 ? "snake-finish-tile" : ""} ${cellTheme}`}
                        >
                          <span className="snake-tile-number relative z-20">{tile}</span>
                          {(ladder || snake) && <span className="snake-tile-effect relative z-20">{ladder ? `🪜↑${ladder}` : `🐍↓${snake}`}</span>}
                          {(tile === 1 || tile === 100) && <span className="relative z-20" aria-hidden="true">{tile === 1 ? "🎁" : "🎄"}</span>}
                          {playersOnTile.length > 0 && (
                            <span className="absolute bottom-0.5 z-20 flex max-w-full flex-wrap justify-center gap-0.5">
                              {playersOnTile.slice(0, 4).map(({ name, index }) => (
                                <span key={name} title={name} className={`snake-token flex h-3 w-3 items-center justify-center rounded-full text-[6px] text-white ${SNAKE_TOKEN_COLORS[index % SNAKE_TOKEN_COLORS.length]}`}>
                                  {name === SANTA_BOT_NAME ? "🤖" : name.slice(0, 1).toUpperCase()}
                                </span>
                              ))}
                            </span>
                          )}
                        </div>
                      );
                    })}
                    <svg className="snake-links pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 100 100" aria-hidden="true">
                      {Object.entries(SNAKE_LADDERS.ladders).map(([startTile, endTile]) => {
                        const start = getSnakeTilePoint(Number(startTile));
                        const end = getSnakeTilePoint(endTile);
                        const dx = end.x - start.x;
                        const dy = end.y - start.y;
                        const length = Math.hypot(dx, dy) || 1;
                        const offsetX = -(dy / length) * 1.1;
                        const offsetY = (dx / length) * 1.1;
                        const railOneStart = `${start.x + offsetX},${start.y + offsetY}`;
                        const railOneEnd = `${end.x + offsetX},${end.y + offsetY}`;
                        const railTwoStart = `${start.x - offsetX},${start.y - offsetY}`;
                        const railTwoEnd = `${end.x - offsetX},${end.y - offsetY}`;
                        return (
                          <g key={`ladder-${startTile}`}>
                            <path d={`M${railOneStart} L${railOneEnd} M${railTwoStart} L${railTwoEnd}`} fill="none" stroke="#92400e" strokeLinecap="round" strokeWidth="2.2" opacity="0.8" />
                            {[0.2, 0.4, 0.6, 0.8].map((step) => (
                              <line
                                key={step}
                                x1={start.x + dx * step + offsetX}
                                y1={start.y + dy * step + offsetY}
                                x2={start.x + dx * step - offsetX}
                                y2={start.y + dy * step - offsetY}
                                stroke="#facc15"
                                strokeWidth="1.2"
                                opacity="0.95"
                              />
                            ))}
                          </g>
                        );
                      })}
                      {Object.entries(SNAKE_LADDERS.snakes).map(([startTile, endTile]) => {
                        const start = getSnakeTilePoint(Number(startTile));
                        const end = getSnakeTilePoint(endTile);
                        const control = `${(start.x + end.x) / 2 + 5},${(start.y + end.y) / 2}`;
                        const path = `M${start.x},${start.y} Q${control} ${end.x},${end.y}`;
                        return (
                          <g key={`snake-${startTile}`}>
                            <path d={path} fill="none" stroke="#7f1d1d" strokeLinecap="round" strokeWidth="3.2" opacity="0.55" />
                            <path d={path} fill="none" stroke="#ef4444" strokeLinecap="round" strokeWidth="1.8" opacity="0.9" />
                            <circle cx={start.x} cy={start.y} r="1.6" fill="#991b1b" />
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-3">
                    <div className={`snake-die flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-amber-300 bg-white text-2xl shadow ${snakeRolling ? "snake-die-rolling" : ""}`} aria-label={`Last dice roll: ${activeSnakeGame.lastRoll ?? "not rolled"}`}>
                      {activeSnakeGame.lastRoll ?? "🎲"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-green-900">
                        {activeSnakeGame.status === "finished"
                        ? `${activeSnakeGame.winner} wins!`
                        : gameMode === "solo" && activeSnakePlayer === SANTA_BOT_NAME
                        ? activeSnakeGame.botPending ? "Santa Bot is thinking..." : "Santa Bot is rolling..."
                        : gameMode === "solo"
                        ? `Your turn: ${activeSnakePlayer}`
                        : memberName === activeSnakePlayer
                        ? `Your turn: ${activeSnakePlayer}`
                        : `Waiting for ${activeSnakePlayer}`}
                      </p>
                      {gameMode === "solo" && activeSnakeGame.status === "playing" && (
                        <p className="mt-1 text-[9px] text-slate-500">
                          {activeSnakeGame.botPending ? "Santa Bot is thinking, then its roll will appear here." : "Santa Bot takes a turn right after you."}
                        </p>
                      )}
                      <p role="status" aria-live="polite" className="mt-1 text-[10px] text-slate-600">{activeSnakeGame.lastEvent}</p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {activeSnakeGame.players.map((name, index) => (
                      <div key={name} className="flex items-center justify-between rounded-xl bg-white/80 px-2 py-1.5 text-[10px]">
                        <span className="flex min-w-0 items-center gap-1.5 font-bold">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${SNAKE_TOKEN_COLORS[index % SNAKE_TOKEN_COLORS.length]}`} />
                          <span className="truncate">{name === SANTA_BOT_NAME ? "🤖 Santa Bot" : name}</span>
                        </span>
                        <b>{activeSnakeGame.positions[name] || 0}/100</b>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-center text-[9px] font-semibold text-slate-500">🎁 Ladders climb · 🐍 Snakes slide · Roll exactly to land on 100</p>
                  {activeSnakeGame.status === "playing" ? (
                    <>
                      {!canRollSnake && (
                        <p className="mt-2 text-center text-[10px] font-bold text-amber-800">
                          {gameMode === "solo" && activeSnakePlayer === SANTA_BOT_NAME
                            ? activeSnakeGame.botPending ? "Santa Bot is thinking..." : "Santa Bot is taking its turn."
                            : `Only ${activeSnakePlayer} can roll from their enrolled phone.`}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={rollSnakeDice}
                        disabled={snakeRolling || !canRollSnake}
                        className="mt-3 w-full rounded-xl bg-green-700 py-3 text-sm font-black text-white disabled:opacity-60"
                      >
                        {snakeRolling ? "Rolling..." : activeSnakeGame.botPending ? "Santa Bot is thinking..." : "🎲 Roll the Dice"}
                      </button>
                    </>
                  ) : (
                    <p className="mt-3 rounded-xl bg-green-100 p-3 text-center text-xs font-black text-green-800">
                      {activeSnakeGame.winner === SANTA_BOT_NAME
                        ? "Santa Bot won this race. Try again!"
                        : players.includes(activeSnakeGame.winner)
                        ? "Winner earns 50 room points."
                        : "Join a room as a member to save leaderboard points."}
                    </p>
                  )}
                </div>
              )}
            </section>
          </main>
        )}

        {tab === "plan" && (
          <main className="space-y-3">
            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-black"><Users className="h-4 w-4 text-green-600" /> Participants</h2>
              <p className="mt-1 text-[10px] text-slate-500">Members enroll themselves using the room invite link.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.participants.map((name) => (
                  <span key={name} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{name}</span>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-black"><Gift className="h-4 w-4 text-red-600" /> Secret Santa</h2>
              <p className="mt-1 text-[10px] text-slate-500">Only enrolled room members are included in the draw.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <input type="number" value={data.budget} onChange={(event) => setData((prev) => ({ ...prev, budget: event.target.value }))} placeholder="Budget LKR" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
                <button onClick={generateSanta} className="rounded-xl bg-red-600 text-xs font-black text-white">Draw Pairs</button>
              </div>
              {data.santaMatches.map((match) => (
                <div key={match.id} className="mt-2 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <b>{match.giver} → {match.receiver}</b>
                  <button onClick={() => whatsapp(`Secret Santa: ${match.giver} is giving to ${match.receiver}. Budget: LKR ${data.budget || "0"}`)} className="text-green-700"><Share2 className="h-4 w-4" /></button>
                </div>
              ))}
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-black">Hangout Poll</h2>
              <input value={pollQuestionDraft} onChange={(event) => setPollQuestionDraft(event.target.value)} onBlur={() => setData((prev) => ({ ...prev, pollQuestion: pollQuestionDraft }))} placeholder="Poll question" className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              {data.pollQuestion && <p className="mt-2 text-xs font-bold">{data.pollQuestion}</p>}
              <div className="mt-2 flex gap-2">
                <input value={pollOptionDraft} onChange={(event) => setPollOptionDraft(event.target.value)} onKeyDown={(event) => event.key === "Enter" && addPollOption()} placeholder="Add poll option" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
                <button onClick={addPollOption} className="rounded-xl bg-green-600 px-3 text-white"><Plus className="h-4 w-4" /></button>
              </div>
              <div className="mt-3 space-y-2">
                {data.pollOptions.map((option) => (
                  <button key={option.id} onClick={() => votePoll(option.id)} className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-bold ${data.myVote === option.id ? "border-green-600 bg-green-50" : "border-slate-200 bg-slate-50"}`}>
                    {option.label} <span className="float-right">{option.votes}</span>
                  </button>
                ))}
              </div>
            </section>
          </main>
        )}

        {tab === "capsule" && (
          <main className="space-y-3">
            <section className="rounded-3xl border border-slate-200 bg-white p-4 text-center shadow-sm">
              <p className="text-[10px] font-black uppercase text-red-600">Holiday Countdown</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {[["Days", countdown.days], ["Hrs", countdown.hours], ["Min", countdown.mins], ["Sec", countdown.secs]].map(([label, value]) => (
                  <div key={label} className="countdown-tile rounded-xl border border-sky-200 bg-sky-50 py-2">
                    <div className="text-xl font-black">{value}</div>
                    <div className="text-[10px] font-bold text-sky-700">{label}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 text-left">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-black text-slate-700">
                  <Sparkles className="h-4 w-4 text-amber-500" /> Story preview
                </p>
                <div className="story-card mx-auto">
                  <div className="story-orbit story-orbit-one" />
                  <div className="story-orbit story-orbit-two" />
                  <div className="story-star story-star-one">✦</div>
                  <div className="story-star story-star-two">✧</div>
                  <div className="story-card-content">
                    <p className="story-eyebrow">A LITTLE HOLIDAY MAGIC</p>
                    <h3>{data.roomName || "Holiday Room"}</h3>
                    <p className="story-caption">THE COUNTDOWN IS ON</p>
                    <div className="story-countdown">
                      <span>{String(countdown.days).padStart(2, "0")}<small>DAYS</small></span>
                      <b>:</b>
                      <span>{String(countdown.hours).padStart(2, "0")}<small>HOURS</small></span>
                      <b>:</b>
                      <span>{String(countdown.mins).padStart(2, "0")}<small>MINS</small></span>
                    </div>
                    <div className="story-leaderboard">
                      <p>ROOM LEADERBOARD</p>
                      {leaderboard.length ? leaderboard.slice(0, 4).map((row, index) => (
                        <div key={row.name} className={index === 0 ? "story-leader story-leader-first" : "story-leader"}>
                          <span><i>{index + 1}</i>{row.name}</span>
                          <b>{row.score} pts</b>
                        </div>
                      )) : <span className="story-empty">Your friends will appear here</span>}
                    </div>
                    <p className="story-footer">MAKE A MEMORY THIS CHRISTMAS</p>
                    <p className="story-footer-sub">Share the cheer · Play together</p>
                  </div>
                </div>
                <button
                  onClick={shareStoryStatus}
                  disabled={storyShareBusy}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3 text-xs font-black text-white shadow-sm transition hover:bg-[#1fb957] active:scale-[0.98] disabled:opacity-60"
                >
                  <Share2 className="h-4 w-4" />
                  {storyShareBusy ? "Preparing story..." : "Share to WhatsApp Status"}
                </button>
                {storyShareMessage && (
                  <p role="status" className="mt-2 text-center text-[11px] font-medium text-slate-600">
                    {storyShareMessage}
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-black"><Lock className="h-4 w-4 text-red-600" /> Time-Locked Notes</h2>
                <button onClick={() => setPreviewUnlocked((value) => !value)} className="text-[10px] font-bold text-slate-600">{previewUnlocked ? "Hide" : "Preview"}</button>
              </div>
              <div className="mt-3 flex gap-2">
                <input value={noteText} onChange={(event) => setNoteText(event.target.value)} placeholder="Secret message" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
                <button onClick={addNote} className="rounded-xl bg-red-600 px-3 text-white"><Send className="h-4 w-4" /></button>
              </div>
              <select value={noteDate} onChange={(event) => setNoteDate(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs">
                <option value="2026-12-24">Unlock Dec 24</option>
                <option value="2026-12-25">Unlock Dec 25</option>
                <option value="2026-12-31">Unlock Dec 31</option>
              </select>
              <div className="mt-3 space-y-2">
                {data.notes.map((note) => {
                  const unlocked = previewUnlocked || now >= new Date(`${note.unlockDate}T00:00:00+05:30`).getTime();
                  return (
                    <div key={note.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex justify-between text-[10px] font-bold"><span>From {note.author}</span><span>{unlocked ? "Unlocked" : `Locked until ${note.unlockDate}`}</span></div>
                      <p className="mt-1 text-xs">{unlocked ? note.text : "Seal intact"}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-black"><Camera className="h-4 w-4 text-green-600" /> Memories</h2>
              <div className="mt-3 flex gap-2">
                <input value={memoryText} onChange={(event) => setMemoryText(event.target.value)} onKeyDown={(event) => event.key === "Enter" && addMemory()} placeholder="Favorite 2026 moment" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
                <button onClick={addMemory} className="rounded-xl bg-green-600 px-3 text-white"><Plus className="h-4 w-4" /></button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {data.memories.map((memory) => (
                  <div key={memory.id} className="rounded-xl border border-slate-200 p-2">
                    <div className="min-h-16 rounded-lg bg-sky-50 p-2 text-center text-xs font-bold">"{memory.caption}"</div>
                    <div className="mt-2 flex justify-between text-[10px] text-slate-500"><span>{memory.author}</span><span>{memory.date}</span></div>
                  </div>
                ))}
              </div>
            </section>
          </main>
        )}
      </div>
    </div>
  );
}
