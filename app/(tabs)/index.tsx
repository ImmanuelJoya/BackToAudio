import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  GestureResponderEvent,
  PanResponder,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const { width, height } = Dimensions.get('window');

// 🆕 NEW: Storage keys
const STORAGE_KEYS = {
  TRACKS: '@sonic_tracks',
  LAST_PLAYED: '@sonic_last_played',
  PLAYLISTS: '@sonic_playlists',
};

interface Track {
  id: string;
  uri: string;
  name: string;
  artist: string;
  album?: string;
  duration?: number;
  artwork?: string;
}

const ACCENT_COLOR = '#FF6B6B';
const BG_COLOR = '#0f1117';
const CARD_BG = '#1a1d26';
const SHADOW_DARK = '#0a0c10';

const generateWaveform = (bars: number = 50): number[] => {
  return Array.from({ length: bars }, (_, i) => {
    const base = 0.2 + Math.random() * 0.8;
    const position = i / bars;
    if (position > 0.4 && position < 0.6) return base * 1.2;
    return base;
  });
};

// 🆕 NEW: Extract metadata from filename
const extractMetadata = (filename: string): { name: string; artist: string } => {
  // Remove extension
  const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');

  // Try to split by common separators: " - ", " – ", "-", "–"
  const separators = [' - ', ' – ', '-', '–'];
  for (const sep of separators) {
    const parts = nameWithoutExt.split(sep);
    if (parts.length >= 2) {
      return {
        artist: parts[0].trim(),
        name: parts.slice(1).join(' - ').trim(),
      };
    }
  }

  // If no separator found, return as-is
  return {
    name: nameWithoutExt,
    artist: 'Unknown Artist',
  };
};

const AnimatedMeshBackground = ({ isPlaying }: { isPlaying: boolean }) => {
  const animValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let animation: Animated.CompositeAnimation;

    if (isPlaying) {
      animation = Animated.loop(
        Animated.timing(animValue, {
          toValue: 1,
          duration: 10000,
          useNativeDriver: false,
        })
      );
      animation.start();
    } else {
      animValue.stopAnimation((value) => {
        Animated.timing(animValue, {
          toValue: Math.round(value),
          duration: 1000,
          useNativeDriver: false,
        }).start();
      });
    }

    return () => {
      animation?.stop();
    };
  }, [isPlaying]);

  const blob1X = animValue.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 30, 0],
  });

  const blob1Y = animValue.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 20, 0],
  });

  const blob2X = animValue.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, -20, 0],
  });

  const blob2Scale = animValue.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.1, 1],
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={['#0f1117', '#1a1d26']}
        style={StyleSheet.absoluteFill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />

      <Animated.View
        style={[
          styles.blob,
          {
            top: -100,
            right: -100,
            width: 400,
            height: 400,
            backgroundColor: 'rgba(255, 107, 107, 0.15)',
            transform: [
              { translateX: blob1X },
              { translateY: blob1Y },
              { scale: blob2Scale },
            ],
          },
        ]}
      />

      <Animated.View
        style={[
          styles.blob,
          {
            bottom: -150,
            left: -100,
            width: 500,
            height: 500,
            backgroundColor: 'rgba(107, 107, 255, 0.1)',
            transform: [
              { translateX: blob2X },
              { scale: blob2Scale },
            ],
          },
        ]}
      />

      <Animated.View
        style={[
          styles.blob,
          {
            top: '40%',
            left: '30%',
            width: 300,
            height: 300,
            backgroundColor: 'rgba(255, 107, 107, 0.05)',
            transform: [
              { translateX: blob1X },
              { translateY: blob2X },
            ],
          },
        ]}
      />
    </View>
  );
};

export default function MusicPlayerScreen() {
  // 🆕 NEW: Loading state
  const [isLoading, setIsLoading] = useState(true);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isLiked, setIsLiked] = useState(false);
  const [waveformData] = useState(generateWaveform(50));
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekProgress, setSeekProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  const waveformRef = useRef<View>(null);
  const [waveformLayout, setWaveformLayout] = useState({ x: 0, width: 0 });

  // 🆕 NEW: Load saved tracks on mount
  useEffect(() => {
    loadSavedTracks();
  }, []);

  // 🆕 NEW: Save tracks whenever they change
  useEffect(() => {
    if (!isLoading) {
      saveTracks();
    }
  }, [tracks, currentTrackIndex]);

  // 🆕 NEW: Load tracks from storage
  const loadSavedTracks = async () => {
    try {
      const savedTracks = await AsyncStorage.getItem(STORAGE_KEYS.TRACKS);
      const lastPlayed = await AsyncStorage.getItem(STORAGE_KEYS.LAST_PLAYED);

      if (savedTracks) {
        const parsed = JSON.parse(savedTracks);
        // Validate URIs still exist
        const validTracks = await validateTracks(parsed);
        setTracks(validTracks);

        if (lastPlayed && validTracks.length > 0) {
          const lastIndex = parseInt(lastPlayed, 10);
          if (lastIndex >= 0 && lastIndex < validTracks.length) {
            setCurrentTrackIndex(lastIndex);
          }
        }
      }
    } catch (err) {
      console.error('Error loading tracks:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // 🆕 NEW: Validate tracks still exist
  const validateTracks = async (trackList: Track[]): Promise<Track[]> => {
    const validTracks: Track[] = [];
    for (const track of trackList) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(track.uri);
        if (fileInfo.exists) {
          validTracks.push(track);
        }
      } catch {
        // File doesn't exist, skip it
      }
    }
    return validTracks;
  };

  // 🆕 NEW: Save tracks to storage
  const saveTracks = async () => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.TRACKS, JSON.stringify(tracks));
      await AsyncStorage.setItem(STORAGE_KEYS.LAST_PLAYED, currentTrackIndex.toString());
    } catch (err) {
      console.error('Error saving tracks:', err);
    }
  };

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
  }, []);

  useEffect(() => {
    if (status?.playing) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        ])
      ).start();

      Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 12000,
          useNativeDriver: true,
        })
      ).start();
    } else {
      pulseAnim.setValue(1);
      rotateAnim.stopAnimation();
    }
  }, [status?.playing]);

  useEffect(() => {
    if (currentTrackIndex >= 0 && tracks[currentTrackIndex]) {
      try {
        player.replace(tracks[currentTrackIndex].uri);
        player.play();
        setError(null);
      } catch (err) {
        setError('Failed to load track');
        console.error('Playback error:', err);
      }
    }
  }, [currentTrackIndex, tracks]);

  const calculateSeekPercent = (pageX: number): number => {
    if (waveformLayout.width === 0) return 0;
    const relativeX = pageX - waveformLayout.x;
    const percentage = (relativeX / waveformLayout.width) * 100;
    return Math.max(0, Math.min(100, percentage));
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        if (!status?.duration) return;
        setIsSeeking(true);
        const percent = calculateSeekPercent(evt.nativeEvent.pageX);
        setSeekProgress(percent);
      },
      onPanResponderMove: (evt: GestureResponderEvent) => {
        if (!status?.duration) return;
        const percent = calculateSeekPercent(evt.nativeEvent.pageX);
        setSeekProgress(percent);
      },
      onPanResponderRelease: (evt: GestureResponderEvent) => {
        if (!status?.duration) {
          setIsSeeking(false);
          return;
        }
        const percent = calculateSeekPercent(evt.nativeEvent.pageX);
        setSeekProgress(percent);
        setIsSeeking(false);
        const seekTime = (percent / 100) * status.duration;
        player.seekTo(seekTime);
      },
    })
  ).current;

  // 🆕 NEW: Improved file picker with metadata
  const pickMusicFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: false, // Don't copy, use original URI
        multiple: true,
      });

      if (!result.canceled && result.assets) {
        const newTracks: Track[] = result.assets.map((asset, index) => {
          const metadata = extractMetadata(asset.name || 'Unknown');
          return {
            id: `${Date.now()}-${index}`,
            uri: asset.uri,
            name: metadata.name,
            artist: metadata.artist,
          };
        });

        // Check for duplicates
        const existingUris = new Set(tracks.map(t => t.uri));
        const uniqueNewTracks = newTracks.filter(t => !existingUris.has(t.uri));

        if (uniqueNewTracks.length < newTracks.length) {
          Alert.alert(
            'Duplicates Skipped',
            `${newTracks.length - uniqueNewTracks.length} file(s) already in library.`
          );
        }

        setTracks(prev => [...prev, ...uniqueNewTracks]);

        // Auto-play first new track if none selected
        if (currentTrackIndex === -1 && uniqueNewTracks.length > 0) {
          setCurrentTrackIndex(tracks.length);
        }
      }
    } catch (err) {
      Alert.alert('Error', 'Failed to access files. Please check permissions.');
      console.error('Error picking files:', err);
    }
  };

  // 🆕 NEW: Clear library
  const clearLibrary = () => {
    Alert.alert(
      'Clear Library',
      'Are you sure you want to remove all tracks?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            player.pause();
            setTracks([]);
            setCurrentTrackIndex(-1);
            await AsyncStorage.removeItem(STORAGE_KEYS.TRACKS);
          }
        },
      ]
    );
  };

  const togglePlayPause = useCallback(() => {
    if (currentTrackIndex === -1) {
      Alert.alert('No Track Selected', 'Add music to start playing.');
      return;
    }

    if (status?.playing) {
      player.pause();
    } else {
      player.play();
    }
  }, [currentTrackIndex, status?.playing, player]);

  const playNext = useCallback(() => {
    if (tracks.length === 0) return;
    const nextIndex = (currentTrackIndex + 1) % tracks.length;
    setCurrentTrackIndex(nextIndex);
    setIsLiked(false);
  }, [tracks.length, currentTrackIndex]);

  const playPrevious = useCallback(() => {
    if (tracks.length === 0) return;
    const prevIndex = currentTrackIndex <= 0 ? tracks.length - 1 : currentTrackIndex - 1;
    setCurrentTrackIndex(prevIndex);
    setIsLiked(false);
  }, [tracks.length, currentTrackIndex]);

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const actualProgress = status?.duration > 0 ? (status.currentTime / status.duration) * 100 : 0;
  const displayProgress = isSeeking ? seekProgress : actualProgress;

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  const WaveformSeekbar = () => {
    const totalBars = waveformData.length;
    const seekIndex = Math.floor((displayProgress / 100) * totalBars);

    return (
      <View
        ref={waveformRef}
        style={styles.waveformContainer}
        {...panResponder.panHandlers}
        onLayout={(event) => {
          const { x, width } = event.nativeEvent.layout;
          setWaveformLayout({ x, width });
        }}
      >
        <View style={styles.waveformRow}>
          {waveformData.map((height, index) => {
            const isPlayed = index <= seekIndex;
            const barHeight = Math.max(6, height * 45);

            return (
              <View
                key={`top-${index}`}
                style={[
                  styles.waveBar,
                  {
                    height: barHeight,
                    backgroundColor: isPlayed ? ACCENT_COLOR : '#4a4f63',
                    opacity: isPlayed ? 1 : 0.6,
                  },
                ]}
              />
            );
          })}
        </View>

        <View style={styles.waveformRowMirror}>
          {waveformData.map((height, index) => {
            const isPlayed = index <= seekIndex;
            const barHeight = Math.max(6, height * 45);

            return (
              <View
                key={`bottom-${index}`}
                style={[
                  styles.waveBar,
                  {
                    height: barHeight,
                    backgroundColor: isPlayed ? ACCENT_COLOR : '#4a4f63',
                    opacity: isPlayed ? 0.4 : 0.2,
                  },
                ]}
              />
            );
          })}
        </View>
      </View>
    );
  };

  const ControlButton = ({ icon, onPress, active = false, size = 20 }: any) => (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.controlBtn, active && styles.controlBtnActive]}
      activeOpacity={0.7}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    >
      <Ionicons name={icon} size={size} color={active ? ACCENT_COLOR : '#8b92a8'} />
    </TouchableOpacity>
  );

  const PlayPauseButton = () => {
    const isPlaying = status?.playing;

    return (
      <TouchableOpacity
        onPress={togglePlayPause}
        style={[styles.playBtn, isPlaying && styles.playBtnActive]}
        activeOpacity={0.7}
        hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
      >
        <Ionicons
          name={isPlaying ? "pause" : "play"}
          size={28}
          color={isPlaying ? ACCENT_COLOR : '#fff'}
        />
      </TouchableOpacity>
    );
  };

  const currentTrack = tracks[currentTrackIndex] || null;

  // 🆕 NEW: Loading screen
  if (isLoading) {
    return (
      <ThemedView style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color={ACCENT_COLOR} />
        <Text style={styles.loadingText}>Loading Library...</Text>
      </ThemedView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.container}>
      <ThemedView style={styles.container}>
        <StatusBar barStyle="light-content" />

        <AnimatedMeshBackground isPlaying={!!status?.playing} />

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.7}>
            <Ionicons name="chevron-down" size={24} color="#8b92a8" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Now Playing</Text>
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.7} onPress={clearLibrary}>
            <Ionicons name="trash-outline" size={20} color="#8b92a8" />
          </TouchableOpacity>
        </View>

        {/* Error Banner */}
        {error && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <View style={styles.mainContent}>
          <View style={styles.leftPanel}>
            <View style={styles.trackInfoSection}>
              <Text style={styles.trackTitle} numberOfLines={2}>
                {currentTrack?.name || 'Select a Track'}
              </Text>
              <Text style={styles.trackArtist}>
                {currentTrack?.artist || 'Add music to play'}
              </Text>
            </View>

            <View style={styles.controlStrip}>
              <ControlButton icon="repeat" size={18} />
              <ControlButton icon="play-skip-back" onPress={playPrevious} />
              <PlayPauseButton />
              <ControlButton icon="play-skip-forward" onPress={playNext} />
              <TouchableOpacity
                style={[styles.likeBtn, isLiked && styles.likeBtnActive]}
                onPress={() => setIsLiked(!isLiked)}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={isLiked ? "heart" : "heart-outline"}
                  size={20}
                  color={isLiked ? ACCENT_COLOR : '#8b92a8'}
                />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.rightPanel}>
            <View style={styles.albumContainer}>
              <View style={styles.albumRing}>
                <View style={styles.albumRingInner}>
                  <Animated.View style={[styles.albumArtWrapper, { transform: [{ rotate: spin }] }]}>
                    <View style={styles.albumArt}>
                      {currentTrack ? (
                        <Ionicons name="musical-note" size={60} color={ACCENT_COLOR} />
                      ) : (
                        <Ionicons name="musical-notes" size={50} color="#4a4f63" />
                      )}
                    </View>
                  </Animated.View>
                </View>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.bottomSection}>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>
              {formatTime(isSeeking ? (seekProgress / 100) * (status?.duration || 0) : status?.currentTime)}
            </Text>
            <Text style={styles.timeText}>{formatTime(status?.duration)}</Text>
          </View>

          <WaveformSeekbar />

          {!currentTrack && (
            <TouchableOpacity
              style={styles.addButton}
              onPress={pickMusicFiles}
              activeOpacity={0.7}
            >
              <Text style={styles.addButtonText}>Add Music</Text>
              <Ionicons name="add-circle" size={20} color={ACCENT_COLOR} />
            </TouchableOpacity>
          )}

          {/* 🆕 NEW: Track counter */}
          {tracks.length > 0 && (
            <Text style={styles.trackCounter}>
              {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} in library
            </Text>
          )}
        </View>

        <TouchableOpacity
          style={styles.fab}
          onPress={pickMusicFiles}
          activeOpacity={0.7}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </TouchableOpacity>
      </ThemedView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BG_COLOR,
  },

  // 🆕 NEW: Loading styles
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#8b92a8',
    marginTop: 16,
    fontSize: 16,
  },

  // 🆕 NEW: Error banner
  errorBanner: {
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
    padding: 12,
    marginHorizontal: 24,
    marginTop: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  errorText: {
    color: ACCENT_COLOR,
    textAlign: 'center',
    fontSize: 14,
  },

  blob: {
    position: 'absolute',
    borderRadius: 200,
    opacity: 0.6,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 20,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#8b92a8',
    letterSpacing: 0.5,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(26, 29, 38, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },

  mainContent: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingTop: 10,
    alignItems: 'center',
  },

  leftPanel: {
    width: 110,
    justifyContent: 'center',
    alignItems: 'flex-start',
    zIndex: 10,
    paddingRight: 10,
  },
  trackInfoSection: {
    marginBottom: 30,
    width: 140,
    minHeight: 80,
    justifyContent: 'center',
  },
  trackTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 8,
    lineHeight: 28,
    textShadowColor: 'rgba(255,107,107,0.3)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
  },
  trackArtist: {
    fontSize: 14,
    color: '#8b92a8',
    marginTop: 4,
  },

  controlStrip: {
    backgroundColor: 'rgba(26, 29, 38, 0.6)',
    borderRadius: 30,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  controlBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 17, 23, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    zIndex: 100,
  },
  controlBtnActive: {
    borderColor: 'rgba(255,107,107,0.3)',
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
  },
  playBtn: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(15, 17, 23, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    zIndex: 100,
  },
  playBtnActive: {
    borderColor: ACCENT_COLOR,
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 15,
  },
  likeBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 17, 23, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    zIndex: 100,
  },
  likeBtnActive: {
    borderColor: 'rgba(255,107,107,0.5)',
    backgroundColor: 'rgba(255,107,107,0.1)',
  },

  rightPanel: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 0,
  },
  albumContainer: {
    position: 'relative',
    width: 260,
    height: 260,
    justifyContent: 'center',
    alignItems: 'center',
  },
  albumRing: {
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(26, 29, 38, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.2,
    shadowRadius: 30,
  },
  albumRingInner: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(15, 17, 23, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  albumArtWrapper: {
    width: 160,
    height: 160,
    borderRadius: 80,
    overflow: 'hidden',
  },
  albumArt: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(42, 46, 66, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 80,
  },

  bottomSection: {
    paddingHorizontal: 24,
    paddingBottom: 50,
    paddingTop: 20,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  timeText: {
    color: '#8b92a8',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    fontWeight: '500',
  },

  waveformContainer: {
    height: 110,
    width: width - 48,
    alignSelf: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    height: 50,
    gap: 2,
    paddingHorizontal: 4,
  },
  waveformRowMirror: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    height: 50,
    gap: 2,
    paddingHorizontal: 4,
    marginTop: 2,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: '#4a4f63',
  },

  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 30,
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(26, 29, 38, 0.6)',
    borderRadius: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  addButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },

  // 🆕 NEW: Track counter
  trackCounter: {
    color: '#666',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 12,
  },

  fab: {
    position: 'absolute',
    bottom: 30,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: ACCENT_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 10,
    zIndex: 1000,
  },
});