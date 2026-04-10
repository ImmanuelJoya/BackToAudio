import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Dimensions,
  Animated,
  StatusBar,
} from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

const { width } = Dimensions.get('window');

interface Track {
  id: string;
  uri: string;
  name: string;
  artist: string;
}

export default function MusicPlayerScreen() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  
  // Create player with no source initially
  const player = useAudioPlayer(null);
  
  // Get reactive status updates - this replaces getStatusAsync!
  const status = useAudioPlayerStatus(player);
  
  const pulseAnim = useState(new Animated.Value(1))[0];

  // Configure audio mode on mount
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
  }, []);

  // Pulse animation for playing indicator
  useEffect(() => {
    if (status?.playing) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [status?.playing]);

  // Load new track when index changes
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
        
        // Auto-play first track if none selected
        if (currentTrackIndex === -1 && newTracks.length > 0) {
          setCurrentTrackIndex(tracks.length); // Index of first new track
        }
      }
    } catch (err) {
      console.error('Error picking files:', err);
    }
  };

  const playTrack = useCallback((index: number) => {
    if (index === currentTrackIndex) {
      // Toggle play/pause for current track
      if (status?.playing) {
        player.pause();
      } else {
        player.play();
      }
    } else {
      // Load new track
      setCurrentTrackIndex(index);
    }
  }, [currentTrackIndex, status?.playing, player]);

  const playNext = () => {
    if (tracks.length === 0) return;
    const nextIndex = (currentTrackIndex + 1) % tracks.length;
    setCurrentTrackIndex(nextIndex);
  };

  const playPrevious = () => {
    if (tracks.length === 0) return;
    const prevIndex = currentTrackIndex <= 0 ? tracks.length - 1 : currentTrackIndex - 1;
    setCurrentTrackIndex(prevIndex);
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const renderTrack = ({ item, index }: { item: Track; index: number }) => {
    const isCurrentTrack = index === currentTrackIndex;
    const isPlaying = isCurrentTrack && status?.playing;
    
    return (
      <TouchableOpacity
        style={[styles.trackItem, isCurrentTrack && styles.activeTrack]}
        onPress={() => playTrack(index)}
        activeOpacity={0.7}
      >
        <View style={styles.trackNumber}>
          {isPlaying ? (
            <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
              <Ionicons name="volume-medium" size={20} color="#FF6B6B" />
            </Animated.View>
          ) : (
            <Text style={styles.trackNumberText}>{index + 1}</Text>
          )}
        </View>
        
        <View style={styles.trackInfo}>
          <Text style={[styles.trackName, isCurrentTrack && styles.activeText]} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.artistName} numberOfLines={1}>
            {item.artist}
          </Text>
        </View>
        
        {isCurrentTrack && (
          <Ionicons name="musical-note" size={20} color="#FF6B6B" />
        )}
      </TouchableOpacity>
    );
  };

  // Calculate progress percentage
  const progressPercent = status?.duration > 0 
    ? (status.currentTime / status.duration) * 100 
    : 0;

  return (
    <ThemedView style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      <View style={styles.header}>
        <Text style={styles.title}>Sonic</Text>
        <Text style={styles.subtitle}>Minimal Music Player</Text>
      </View>

      <FlatList
        data={tracks}
        renderItem={renderTrack}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="musical-notes" size={64} color="#333" />
            <ThemedText style={styles.emptyText}>No tracks yet</ThemedText>
            <ThemedText style={styles.emptySubtext}>Tap + to add your local music files</ThemedText>
          </View>
        }
      />

      {currentTrackIndex >= 0 && tracks[currentTrackIndex] && (
        <View style={styles.miniPlayer}>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
          
          <View style={styles.playerContent}>
            <View style={styles.nowPlaying}>
              <Text style={styles.nowPlayingTitle} numberOfLines={1}>
                {tracks[currentTrackIndex].name}
              </Text>
              <Text style={styles.nowPlayingArtist} numberOfLines={1}>
                {formatTime(status?.currentTime)} / {formatTime(status?.duration)}
              </Text>
            </View>
            
            <View style={styles.controls}>
              <TouchableOpacity onPress={playPrevious} style={styles.controlBtn}>
                <Ionicons name="play-skip-back" size={28} color="#fff" />
              </TouchableOpacity>
              
              <TouchableOpacity 
                onPress={() => playTrack(currentTrackIndex)} 
                style={styles.playBtn}
              >
                <Ionicons 
                  name={status?.playing ? "pause" : "play"} 
                  size={32} 
                  color="#FF6B6B" 
                />
              </TouchableOpacity>
              
              <TouchableOpacity onPress={playNext} style={styles.controlBtn}>
                <Ionicons name="play-skip-forward" size={28} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      <TouchableOpacity style={styles.addButton} onPress={pickMusicFiles}>
        <Ionicons name="add" size={32} color="#fff" />
      </TouchableOpacity>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0A',
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FF6B6B',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 180,
  },
  trackItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginVertical: 4,
    borderRadius: 12,
    backgroundColor: '#141414',
  },
  activeTrack: {
    backgroundColor: '#1F1F1F',
    borderLeftWidth: 3,
    borderLeftColor: '#FF6B6B',
  },
  trackNumber: {
    width: 40,
    alignItems: 'center',
  },
  trackNumberText: {
    color: '#666',
    fontSize: 14,
    fontWeight: '600',
  },
  trackInfo: {
    flex: 1,
    marginLeft: 12,
  },
  trackName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  activeText: {
    color: '#FF6B6B',
  },
  artistName: {
    color: '#666',
    fontSize: 13,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 100,
  },
  emptyText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
  },
  emptySubtext: {
    color: '#666',
    fontSize: 14,
    marginTop: 8,
  },
  miniPlayer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#141414',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 24,
    paddingBottom: 34,
  },
  progressBar: {
    height: 3,
    backgroundColor: '#333',
    borderRadius: 2,
    marginBottom: 16,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FF6B6B',
    borderRadius: 2,
  },
  playerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nowPlaying: {
    flex: 1,
    marginRight: 16,
  },
  nowPlayingTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  nowPlayingArtist: {
    color: '#666',
    fontSize: 12,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  controlBtn: {
    padding: 8,
  },
  playBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  addButton: {
    position: 'absolute',
    bottom: 140,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FF6B6B',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6B6B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
});