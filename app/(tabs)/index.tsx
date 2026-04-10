import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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

const { width, height } = Dimensions.get('window');

interface Track {
  id: string;
  uri: string;
  name: string;
  artist: string;
}

const ACCENT_COLOR = '#FF6B6B';
const BG_COLOR = '#1a1d29';
const CARD_BG = '#232636';
const SHADOW_DARK = '#12141c';
const SHADOW_LIGHT = '#2a2e42';

// Generate realistic waveform data
const generateWaveform = (bars: number = 50): number[] => {
  return Array.from({ length: bars }, (_, i) => {
    // Create varied heights for realistic look
    const base = 0.2 + Math.random() * 0.8;
    // Make middle section slightly different
    const position = i / bars;
    if (position > 0.4 && position < 0.6) {
      return base * 1.2; // Slightly taller in middle
    }
    return base;
  });
};

export default function MusicPlayerScreen() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isLiked, setIsLiked] = useState(false);
  const [waveformData] = useState(generateWaveform(50));
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekProgress, setSeekProgress] = useState(0);
  
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  
  const pulseAnim = useState(new Animated.Value(1))[0];
  const rotateAnim = useState(new Animated.Value(0))[0];
  
  // Ref for waveform container layout
  const waveformRef = useRef<View>(null);
  const [waveformLayout, setWaveformLayout] = useState({ x: 0, width: 0 });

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
      player.replace(tracks[currentTrackIndex].uri);
      player.play();
    }
  }, [currentTrackIndex, tracks]);

  // Calculate seek percentage from touch X coordinate
  const calculateSeekPercent = (pageX: number): number => {
    if (waveformLayout.width === 0) return 0;
    const relativeX = pageX - waveformLayout.x;
    const percentage = (relativeX / waveformLayout.width) * 100;
    return Math.max(0, Math.min(100, percentage));
  };

  // Pan responder for waveform seeking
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
        
        // Apply the seek to player
        const seekTime = (percent / 100) * status.duration;
        player.seekTo(seekTime);
      },
    })
  ).current;

  const pickMusicFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
        multiple: true,
      });
      
      if (!result.canceled && result.assets) {
        const newTracks: Track[] = result.assets.map((asset, index) => ({
          id: `${Date.now()}-${index}`,
          uri: asset.uri,
          name: asset.name?.replace(/\.[^/.]+$/, '') || 'Unknown Track',
          artist: 'Unknown Artist',
        }));
        
        setTracks(prev => [...prev, ...newTracks]);
        if (currentTrackIndex === -1 && newTracks.length > 0) {
          setCurrentTrackIndex(tracks.length);
        }
      }
    } catch (err) {
      console.error('Error picking files:', err);
    }
  };

  const playTrack = useCallback((index: number) => {
    if (index === currentTrackIndex) {
      if (status?.playing) {
        player.pause();
      } else {
        player.play();
      }
    } else {
      setCurrentTrackIndex(index);
      setIsLiked(false);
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

  // Calculate actual progress from player
  const actualProgress = status?.duration > 0 ? (status.currentTime / status.duration) * 100 : 0;
  
  // Use seek progress while dragging, otherwise use actual progress
  const displayProgress = isSeeking ? seekProgress : actualProgress;

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  // Waveform component with TRUE MIRROR EFFECT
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
        {/* Top bars - main waveform */}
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
        
        {/* Bottom bars - MIRROR/REFLECTION (flipped) */}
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

  const PlayButton = () => (
    <TouchableOpacity 
      onPress={() => playTrack(currentTrackIndex)}
      style={[styles.playBtn, status?.playing && styles.playBtnActive]}
      activeOpacity={0.7}
      hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
    >
      <Ionicons 
        name={status?.playing ? "pause" : "play"} 
        size={28} 
        color={status?.playing ? ACCENT_COLOR : '#fff'} 
      />
    </TouchableOpacity>
  );

  const currentTrack = tracks[currentTrackIndex] || null;

  return (
    <ThemedView style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} activeOpacity={0.7}>
          <Ionicons name="chevron-down" size={24} color="#8b92a8" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Now Playing</Text>
        <TouchableOpacity style={styles.iconBtn} activeOpacity={0.7}>
          <Ionicons name="ellipsis-horizontal" size={24} color="#8b92a8" />
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <View style={styles.mainContent}>
        {/* Left Side - Track Info & Controls */}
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
            <PlayButton />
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

        {/* Right Side - Album Art */}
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

      {/* Bottom - Mirrored Waveform Seekbar */}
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
      </View>

      <TouchableOpacity 
        style={styles.fab} 
        onPress={pickMusicFiles}
        activeOpacity={0.7}
      >
        <Ionicons name="list" size={24} color="#fff" />
      </TouchableOpacity>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BG_COLOR,
  },
  
  // Header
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
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  
  // Main Content
  mainContent: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 24,
    paddingTop: 20,
  },
  
  // Left Panel
  leftPanel: {
    width: 100,
    justifyContent: 'center',
    alignItems: 'flex-start',
    zIndex: 10,
  },
  trackInfoSection: {
    marginBottom: 40,
    width: 120,
  },
  trackTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 8,
    lineHeight: 30,
  },
  trackArtist: {
    fontSize: 14,
    color: '#8b92a8',
  },
  
  // Control Strip
  controlStrip: {
    backgroundColor: CARD_BG,
    borderRadius: 30,
    paddingVertical: 20,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 16,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 6, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  controlBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    elevation: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.03)',
    zIndex: 100,
  },
  controlBtnActive: {
    shadowColor: ACCENT_COLOR,
    shadowOpacity: 0.3,
  },
  playBtn: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    zIndex: 100,
  },
  playBtnActive: {
    shadowColor: ACCENT_COLOR,
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  likeBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.03)',
    zIndex: 100,
  },
  likeBtnActive: {
    shadowColor: ACCENT_COLOR,
    shadowOpacity: 0.3,
  },
  
  // Right Panel
  rightPanel: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: -20,
  },
  albumContainer: {
    position: 'relative',
    width: 280,
    height: 280,
    justifyContent: 'center',
    alignItems: 'center',
  },
  albumRing: {
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 10, height: 10 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  albumRingInner: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 10,
    borderWidth: 3,
    borderColor: SHADOW_LIGHT,
  },
  albumArtWrapper: {
    width: 180,
    height: 180,
    borderRadius: 90,
    overflow: 'hidden',
  },
  albumArt: {
    width: '100%',
    height: '100%',
    backgroundColor: '#2a2e42',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 90,
  },
  
  // Bottom Section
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
  
  // Waveform - TRUE MIRROR EFFECT
  waveformContainer: {
    height: 110,
    width: width - 48,
    alignSelf: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'flex-end', // Align to bottom (top row grows up)
    justifyContent: 'center',
    height: 50,
    gap: 2,
    paddingHorizontal: 4,
  },
  waveformRowMirror: {
    flexDirection: 'row',
    alignItems: 'flex-start', // Align to top (bottom row grows down for mirror effect)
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
  
  // Add Button
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 30,
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: CARD_BG,
    borderRadius: 16,
    gap: 8,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // FAB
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
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
    zIndex: 1000,
  },
});