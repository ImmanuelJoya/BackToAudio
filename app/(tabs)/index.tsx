import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList,
  Image,
  ScrollView,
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
  albumArt?: string;
}

const ACCENT_COLOR = '#FF6B6B';
const BG_COLOR = '#1a1d29'; // Dark blue-gray
const CARD_BG = '#232636';
const SHADOW_LIGHT = '#2a2e42';
const SHADOW_DARK = '#12141c';

export default function MusicPlayerScreen() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isLiked, setIsLiked] = useState(false);
  
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  
  const pulseAnim = useState(new Animated.Value(1))[0];
  const rotateAnim = useState(new Animated.Value(0))[0];
  const slideAnim = useState(new Animated.Value(0))[0];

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
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
        ])
      ).start();
      
      // Rotate album art slowly
      Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 10000,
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
      status?.playing ? player.pause() : player.play();
    } else {
      setCurrentTrackIndex(index);
      setIsLiked(false);
    }
  }, [currentTrackIndex, status?.playing, player]);

  const playNext = () => {
    if (tracks.length === 0) return;
    const nextIndex = (currentTrackIndex + 1) % tracks.length;
    setCurrentTrackIndex(nextIndex);
    setIsLiked(false);
  };

  const playPrevious = () => {
    if (tracks.length === 0) return;
    const prevIndex = currentTrackIndex <= 0 ? tracks.length - 1 : currentTrackIndex - 1;
    setCurrentTrackIndex(prevIndex);
    setIsLiked(false);
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercent = status?.duration > 0 ? (status.currentTime / status.duration) * 100 : 0;

  // Neumorphic button with icon
  const NeuIcon = ({ icon, onPress, active = false, size = 24, style }: any) => (
    <TouchableOpacity 
      onPress={onPress} 
      style={[styles.neuIcon, active && styles.neuIconActive, style]}
      activeOpacity={0.8}
    >
      <Ionicons name={icon} size={size} color={active ? ACCENT_COLOR : '#8b92a8'} />
    </TouchableOpacity>
  );

  // Main control button (play/pause)
  const MainButton = ({ onPress, icon, active }: any) => (
    <TouchableOpacity onPress={onPress} style={styles.mainButton}>
      <View style={styles.mainButtonInner}>
        <Ionicons name={icon} size={32} color={active ? ACCENT_COLOR : '#fff'} />
      </View>
    </TouchableOpacity>
  );

  // Playlist card
  const PlaylistCard = ({ title, subtitle, image, onPress }: any) => (
    <TouchableOpacity onPress={onPress} style={styles.playlistCard}>
      <View style={styles.playlistCardInner}>
        <View style={styles.playlistImageContainer}>
          {image ? (
            <Image source={{ uri: image }} style={styles.playlistImage} />
          ) : (
            <View style={styles.playlistPlaceholder}>
              <Ionicons name="musical-note" size={32} color={ACCENT_COLOR} />
            </View>
          )}
        </View>
        <Text style={styles.playlistTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.playlistSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
    </TouchableOpacity>
  );

  // Track list item
  const TrackItem = ({ item, index }: { item: Track; index: number }) => {
    const isCurrentTrack = index === currentTrackIndex;
    const isPlaying = isCurrentTrack && status?.playing;
    
    return (
      <TouchableOpacity
        style={[styles.trackItem, isCurrentTrack && styles.activeTrackItem]}
        onPress={() => playTrack(index)}
        activeOpacity={0.7}
      >
        <View style={styles.trackImageContainer}>
          {isPlaying ? (
            <Animated.View style={[styles.equalizer, { transform: [{ scale: pulseAnim }] }]}>
              <View style={styles.eqBar} />
              <View style={[styles.eqBar, { height: 12, marginTop: 4 }]} />
              <View style={[styles.eqBar, { height: 8 }]} />
            </Animated.View>
          ) : (
            <Text style={styles.trackNumber}>{index + 1}</Text>
          )}
        </View>
        <View style={styles.trackInfo}>
          <Text style={[styles.trackName, isCurrentTrack && styles.activeTrackText]} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.trackArtist} numberOfLines={1}>{item.artist}</Text>
        </View>
        <NeuIcon icon="ellipsis-horizontal" size={20} />
      </TouchableOpacity>
    );
  };

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  return (
    <ThemedView style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <View style={styles.header}>
          <NeuIcon icon="menu" size={24} />
          <Text style={styles.headerTitle}>Sonic</Text>
          <NeuIcon icon="search" size={24} />
        </View>

        {/* Main Player Section */}
        {currentTrackIndex >= 0 && tracks[currentTrackIndex] ? (
          <View style={styles.playerSection}>
            {/* Left Controls */}
            <View style={styles.leftControls}>
              <NeuIcon icon="repeat" size={20} />
              <NeuIcon icon="play-skip-back" size={24} onPress={playPrevious} />
              <MainButton 
                onPress={() => playTrack(currentTrackIndex)} 
                icon={status?.playing ? "pause" : "play"}
                active={status?.playing}
              />
              <NeuIcon icon="play-skip-forward" size={24} onPress={playNext} />
              <NeuIcon icon="shuffle" size={20} />
            </View>

            {/* Center - Album Art with Ring */}
            <View style={styles.albumSection}>
              <View style={styles.albumRing}>
                <Animated.View style={[styles.albumContainer, { transform: [{ rotate: spin }] }]}>
                  <View style={styles.albumArt}>
                    <Ionicons name="musical-note" size={48} color={ACCENT_COLOR} />
                  </View>
                </Animated.View>
              </View>
              
              {/* Track Info Below Album */}
              <View style={styles.trackMeta}>
                <Text style={styles.trackTitle} numberOfLines={1}>
                  {tracks[currentTrackIndex].name}
                </Text>
                <Text style={styles.trackArtistName} numberOfLines={1}>
                  {tracks[currentTrackIndex].artist}
                </Text>
              </View>
            </View>

            {/* Right - Like Button */}
            <View style={styles.rightControl}>
              <TouchableOpacity 
                onPress={() => setIsLiked(!isLiked)}
                style={[styles.likeButton, isLiked && styles.likeButtonActive]}
              >
                <Ionicons 
                  name={isLiked ? "heart" : "heart-outline"} 
                  size={24} 
                  color={isLiked ? ACCENT_COLOR : '#8b92a8'} 
                />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.emptyPlayer}>
            <View style={styles.albumRing}>
              <View style={styles.albumContainer}>
                <View style={styles.albumArt}>
                  <Ionicons name="musical-notes" size={48} color="#4a4f63" />
                </View>
              </View>
            </View>
            <Text style={styles.emptyText}>Select a track to play</Text>
          </View>
        )}

        {/* Progress Bar */}
        {currentTrackIndex >= 0 && (
          <View style={styles.progressSection}>
            <Text style={styles.timeText}>{formatTime(status?.currentTime)}</Text>
            <View style={styles.progressTrack}>
              <View style={styles.progressBg} />
              <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
              <View style={[styles.progressThumb, { left: `${progressPercent}%` }]} />
            </View>
            <Text style={styles.timeText}>{formatTime(status?.duration)}</Text>
          </View>
        )}

        {/* Trending/Quick Picks */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Trending</Text>
            <NeuIcon icon="arrow-forward" size={16} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
            {tracks.slice(0, 5).map((track, idx) => (
              <TouchableOpacity key={track.id} style={styles.trendingItem} onPress={() => playTrack(idx)}>
                <View style={styles.trendingImage}>
                  <Ionicons name="musical-note" size={24} color={ACCENT_COLOR} />
                </View>
                <Text style={styles.trendingText} numberOfLines={1}>{track.name}</Text>
              </TouchableOpacity>
            ))}
            {tracks.length === 0 && (
              <View style={styles.trendingPlaceholder}>
                <Text style={styles.placeholderText}>Add music to see trending</Text>
              </View>
            )}
          </ScrollView>
        </View>

        {/* Popular Playlists */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Your Library</Text>
            <NeuIcon icon="arrow-forward" size={16} />
          </View>
          <View style={styles.playlistGrid}>
            <PlaylistCard 
              title="All Tracks" 
              subtitle={`${tracks.length} songs`} 
              onPress={() => {}}
            />
            <PlaylistCard 
              title="Favorites" 
              subtitle="Liked songs" 
              onPress={() => {}}
            />
          </View>
        </View>

        {/* Track List */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Tracks</Text>
            <TouchableOpacity onPress={pickMusicFiles}>
              <View style={styles.addSmallButton}>
                <Ionicons name="add" size={16} color={ACCENT_COLOR} />
              </View>
            </TouchableOpacity>
          </View>
          <FlatList
            data={tracks}
            renderItem={({ item, index }) => <TrackItem item={item} index={index} />}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            contentContainerStyle={styles.trackList}
          />
          {tracks.length === 0 && (
            <View style={styles.noTracks}>
              <Text style={styles.noTracksText}>No tracks yet. Tap + to add music.</Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Floating Add Button */}
      <TouchableOpacity style={styles.fab} onPress={pickMusicFiles}>
        <View style={styles.fabInner}>
          <Ionicons name="add" size={28} color="#fff" />
        </View>
      </TouchableOpacity>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BG_COLOR,
  },
  scrollContent: {
    paddingBottom: 100,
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
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.5,
  },
  
  // Neumorphic Elements
  neuIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    // Soft shadow
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 8,
    // Inner highlight
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  neuIconActive: {
    shadowColor: ACCENT_COLOR,
    shadowOpacity: 0.3,
  },
  
  // Player Section
  playerSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 30,
  },
  leftControls: {
    alignItems: 'center',
    gap: 16,
  },
  rightControl: {
    alignItems: 'center',
  },
  likeButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  likeButtonActive: {
    shadowColor: ACCENT_COLOR,
    shadowOpacity: 0.4,
  },
  
  // Main Button (Play/Pause)
  mainButton: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 6, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  mainButtonInner: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Album Art
  albumSection: {
    alignItems: 'center',
    flex: 1,
  },
  albumRing: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    // Outer ring shadow
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 8, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 15,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.03)',
  },
  albumContainer: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    // Inner shadow
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 3,
    borderColor: SHADOW_LIGHT,
  },
  albumArt: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: '#2a2e42',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  trackMeta: {
    marginTop: 20,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  trackTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 6,
  },
  trackArtistName: {
    fontSize: 14,
    color: '#8b92a8',
    textAlign: 'center',
  },
  
  // Empty State
  emptyPlayer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    marginTop: 20,
    color: '#8b92a8',
    fontSize: 16,
  },
  
  // Progress
  progressSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 30,
    marginBottom: 30,
    gap: 12,
  },
  timeText: {
    color: '#8b92a8',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    width: 40,
    textAlign: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 6,
    position: 'relative',
  },
  progressBg: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    backgroundColor: '#2a2e42',
    borderRadius: 3,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
  },
  progressFill: {
    position: 'absolute',
    height: '100%',
    backgroundColor: ACCENT_COLOR,
    borderRadius: 3,
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
  },
  progressThumb: {
    position: 'absolute',
    top: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#fff',
    marginLeft: -8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 5,
  },
  
  // Sections
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  horizontalScroll: {
    paddingLeft: 24,
  },
  
  // Trending
  trendingItem: {
    width: 80,
    marginRight: 16,
    alignItems: 'center',
  },
  trendingImage: {
    width: 70,
    height: 70,
    borderRadius: 20,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  trendingText: {
    color: '#fff',
    fontSize: 12,
    textAlign: 'center',
  },
  trendingPlaceholder: {
    width: 200,
    height: 70,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    color: '#4a4f63',
    fontSize: 12,
  },
  
  // Playlists
  playlistGrid: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    gap: 16,
  },
  playlistCard: {
    flex: 1,
    height: 160,
    borderRadius: 24,
    backgroundColor: CARD_BG,
    padding: 4,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 6, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 10,
  },
  playlistCardInner: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.02)',
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  playlistImageContainer: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    overflow: 'hidden',
  },
  playlistImage: {
    width: '100%',
    height: '100%',
  },
  playlistPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playlistTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  playlistSubtitle: {
    color: '#8b92a8',
    fontSize: 11,
  },
  
  // Track List
  trackList: {
    paddingHorizontal: 24,
    gap: 12,
  },
  trackItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: CARD_BG,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.03)',
  },
  activeTrackItem: {
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderColor: 'rgba(255, 107, 107, 0.2)',
  },
  trackImageContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: BG_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
  },
  trackNumber: {
    color: '#8b92a8',
    fontSize: 14,
    fontWeight: '600',
  },
  equalizer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 20,
    gap: 3,
  },
  eqBar: {
    width: 3,
    height: 16,
    backgroundColor: ACCENT_COLOR,
    borderRadius: 2,
  },
  trackInfo: {
    flex: 1,
  },
  trackName: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  activeTrackText: {
    color: ACCENT_COLOR,
  },
  trackArtist: {
    color: '#8b92a8',
    fontSize: 12,
  },
  noTracks: {
    paddingHorizontal: 24,
    paddingVertical: 40,
    alignItems: 'center',
  },
  noTracksText: {
    color: '#4a4f63',
    fontSize: 14,
  },
  addSmallButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: CARD_BG,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: SHADOW_DARK,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
  },
  
  // FAB
  fab: {
    position: 'absolute',
    bottom: 30,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: ACCENT_COLOR,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: ACCENT_COLOR,
    shadowOffset: { width: 4, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
  },
  fabInner: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
});