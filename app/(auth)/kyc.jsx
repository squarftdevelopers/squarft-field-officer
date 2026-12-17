import { pickUpload } from "../../utils/pickUpload";
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch } from 'react-redux';
import { kycAPI } from '../../services/api';
import { setKycState } from '../../store/slices/authSlice';
import KycImageLightbox from '../../components/KycImageLightbox';

const isApprovedStatus = (status) => ['verified', 'approved'].includes(String(status || '').toLowerCase());
const isReviewStatus = (status) => String(status || '').toLowerCase() === 'under_review';

const getFileName = (asset, fallbackName) => {
  if (asset?.fileName) return asset.fileName;
  const extension = asset?.uri?.split('.').pop()?.split('?')[0] || 'jpg';
  return `${fallbackName}.${extension}`;
};

const appendFile = (formData, key, asset, fallbackName) => {
  if (!asset?.uri || asset.uri.startsWith('http')) return;
  formData.append(key, {
    uri: asset.uri,
    name: getFileName(asset, fallbackName),
    type: asset.mimeType || asset.type || 'image/jpeg',
  });
};

const UploadBox = ({ label, value, existingUrl, icon, onPress, onRemove, onPreview, useCamera }) => (
  <View style={styles.fieldBlock}>
    <Text style={styles.label}>{label}</Text>
    {value || existingUrl ? (
      <View style={styles.uploadedCard}>
        <View style={styles.fileRow}>
          <View style={styles.fileIcon}>
            <MaterialCommunityIcons name={useCamera ? 'camera' : 'file-image-outline'} size={20} color="#4A43EC" />
          </View>
          <Text style={styles.fileName} numberOfLines={1}>
            {value?.fileName || 'Document uploaded'}
          </Text>
          {value ? (
            <Pressable onPress={onRemove} style={styles.removeButton}>
              <Ionicons name="trash-outline" size={18} color="#DC2626" />
            </Pressable>
          ) : (
            <Pressable onPress={onPress} style={styles.replaceButton}>
              <Text style={styles.replaceText}>Replace</Text>
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${label} full size`}
          onPress={() => onPreview?.(value?.uri || existingUrl)}
          style={styles.previewButton}
        >
          <Image source={{ uri: value?.uri || existingUrl }} style={styles.preview} resizeMode="contain" />
          <View style={styles.previewHint}>
            <MaterialCommunityIcons name="magnify-plus-outline" size={15} color="#FFFFFF" />
            <Text style={styles.previewHintText}>View full size</Text>
          </View>
        </Pressable>
      </View>
    ) : (
      <Pressable onPress={onPress} style={styles.uploadBox}>
        <View style={styles.uploadIcon}>
          <MaterialCommunityIcons name={icon} size={28} color="#4A43EC" />
        </View>
        <Text style={styles.uploadTitle}>{useCamera ? 'Take Selfie or Upload' : 'Upload Image'}</Text>
        <Text style={styles.uploadHint}>JPG, PNG, or WEBP · Maximum 5 MB</Text>
      </Pressable>
    )}
  </View>
);

export default function KycScreen() {
  const dispatch = useDispatch();
  const params = useLocalSearchParams();
  const [kyc, setKyc] = useState(null);
  const [status, setStatus] = useState(params.status || 'missing');
  const [rejectionReason, setRejectionReason] = useState(params.rejectionReason || '');
  const [fetchingKyc, setFetchingKyc] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [aadharFront, setAadharFront] = useState(null);
  const [aadharBack, setAadharBack] = useState(null);
  const [panCard, setPanCard] = useState(null);
  const [aadharNumber, setAadharNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [previewImage, setPreviewImage] = useState(null);

  const loadKycStatus = useCallback(async () => {
    setFetchingKyc(true);
    try {
      const response = await kycAPI.getMyKyc();
      const data = response?.data || { verification_status: 'missing' };
      setKyc(data);
      setStatus(data.verification_status || 'missing');
      setRejectionReason(data.rejection_reason || '');
      setAadharNumber(data.aadhar_number || '');
      setPanNumber(data.pan_number || '');
    } catch (error) {
      Alert.alert('Unable to Load KYC', error.response?.data?.message || error.message || 'Please try again.');
    } finally {
      setFetchingKyc(false);
    }
  }, []);

  useEffect(() => {
    loadKycStatus();
  }, [loadKycStatus]);

  const pickIdentityImage = async (setter) => {
    const result = await pickUpload({ allowsEditing: true, quality: 0.8 });
    if (!result.canceled && result.assets?.[0]) setter(result.assets[0]);
  };

  const pickImage = async (setter, useCamera = false) => {
    const permission = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
      Alert.alert('Permission Needed', useCamera ? 'Camera permission is required.' : 'Photo library permission is required.');
      return;
    }

    const result = useCamera
      ? await ImagePicker.launchCameraAsync({
          cameraType: ImagePicker.CameraType.front,
          allowsEditing: true,
          quality: 0.8,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          quality: 0.8,
        });

    if (!result.canceled) setter(result.assets[0]);
  };

  const pickSelfie = () => {
    Alert.alert(
      'Profile Photo',
      'Take a new selfie or upload one from your gallery.',
      [
        { text: 'Take Selfie', onPress: () => pickImage(setProfilePhoto, true) },
        { text: 'Upload from Gallery', onPress: () => pickImage(setProfilePhoto, false) },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const handleSubmit = async () => {
    const cleanAadhaar = aadharNumber.replace(/\D/g, '');
    const cleanPan = panNumber.trim().toUpperCase();
    const missingDocument =
      (!profilePhoto && !kyc?.profile_photo_url) ||
      (!aadharFront && !kyc?.aadhar_front_url) ||
      (!aadharBack && !kyc?.aadhar_back_url) ||
      (!panCard && !kyc?.pan_card_url);

    if (missingDocument) {
      Alert.alert('Incomplete KYC', 'Please upload profile photo, Aadhaar front, Aadhaar back, and PAN card.');
      return;
    }
    if (cleanAadhaar.length !== 12) {
      Alert.alert('Invalid Aadhaar', 'Please enter a valid 12-digit Aadhaar number.');
      return;
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
      Alert.alert('Invalid PAN', 'Please enter a valid PAN number.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      appendFile(formData, 'profile_photo', profilePhoto, 'profile-photo');
      appendFile(formData, 'aadhar_front', aadharFront, 'aadhar-front');
      appendFile(formData, 'aadhar_back', aadharBack, 'aadhar-back');
      appendFile(formData, 'pan_card', panCard, 'pan-card');
      formData.append('aadhar_number', cleanAadhaar);
      formData.append('pan_number', cleanPan);

      if (kyc?.id) {
        await kycAPI.updateKyc(formData);
      } else {
        await kycAPI.uploadKyc(formData);
      }

      const submitted = await kycAPI.submitKyc();
      setKyc(submitted.data);
      setStatus(submitted.data?.verification_status || 'under_review');
      dispatch(setKycState(submitted.data?.verification_status || 'under_review'));
      setRejectionReason('');
      router.replace('/(tabs)/home');
    } catch (error) {
      await loadKycStatus();
      Alert.alert('KYC Failed', error.response?.data?.message || error.message || 'Unable to submit KYC. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/home');
  };

  const currentStatus = String(status || '').toLowerCase();
  const showStatusOnly = isApprovedStatus(currentStatus) || isReviewStatus(currentStatus);
  const isRejected = currentStatus === 'rejected';

  if (fetchingKyc) {
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" color="#4A43EC" />
        <Text style={styles.loaderText}>Loading KYC status...</Text>
      </View>
    );
  }

  if (showStatusOnly) {
    return <Redirect href="/(tabs)/home" />;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Pressable onPress={handleBack} style={styles.logoutButtonHeader}>
          <Ionicons name="arrow-back" size={22} color="#111827" />
        </Pressable>
        <Text style={styles.headerTitle}>KYC Verification</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {isRejected && (
            <View style={styles.rejectedBanner}>
              <MaterialCommunityIcons name="alert-circle-outline" size={20} color="#DC2626" />
              <Text style={styles.rejectedText}>
                Your KYC was rejected{rejectionReason ? `: ${rejectionReason}` : '. Please re-upload valid documents.'}
              </Text>
            </View>
          )}

          <Text style={styles.subtitle}>
            Upload all identity documents. Dashboard access unlocks after admin approval.
          </Text>

          <UploadBox
            label="Profile Photo / Selfie"
            value={profilePhoto}
            existingUrl={kyc?.profile_photo_url}
            icon="camera-outline"
            useCamera
            onPress={pickSelfie}
            onRemove={() => setProfilePhoto(null)}
            onPreview={setPreviewImage}
          />
          <UploadBox
            label="Aadhaar Front"
            value={aadharFront}
            existingUrl={kyc?.aadhar_front_url}
            icon="cloud-upload-outline"
            onPress={() => pickIdentityImage(setAadharFront)}
            onRemove={() => setAadharFront(null)}
            onPreview={setPreviewImage}
          />
          <UploadBox
            label="Aadhaar Back"
            value={aadharBack}
            existingUrl={kyc?.aadhar_back_url}
            icon="cloud-upload-outline"
            onPress={() => pickIdentityImage(setAadharBack)}
            onRemove={() => setAadharBack(null)}
            onPreview={setPreviewImage}
          />
          <UploadBox
            label="PAN Card"
            value={panCard}
            existingUrl={kyc?.pan_card_url}
            icon="card-account-details-outline"
            onPress={() => pickIdentityImage(setPanCard)}
            onRemove={() => setPanCard(null)}
            onPreview={setPreviewImage}
          />

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Aadhaar Number</Text>
            <TextInput
              value={aadharNumber}
              onChangeText={(value) => setAadharNumber(value.replace(/\D/g, '').slice(0, 12))}
              keyboardType="number-pad"
              placeholder="Enter 12-digit Aadhaar number"
              placeholderTextColor="#9CA3AF"
              style={styles.input}
              maxLength={12}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>PAN Number</Text>
            <TextInput
              value={panNumber}
              onChangeText={(value) => setPanNumber(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
              autoCapitalize="characters"
              placeholder="ABCDE1234F"
              placeholderTextColor="#9CA3AF"
              style={styles.input}
              maxLength={10}
            />
          </View>

          <Pressable
            onPress={handleSubmit}
            disabled={submitting}
            style={[styles.submitButton, submitting && styles.disabledButton]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>{isRejected ? 'Re-submit KYC' : 'Submit KYC'}</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      <KycImageLightbox
        visible={Boolean(previewImage)}
        uri={previewImage}
        onClose={() => setPreviewImage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  loaderContainer: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  loaderText: { color: '#6B7280', fontSize: 14, marginTop: 12 },
  header: {
    paddingHorizontal: 22,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerSpacer: { width: 28 },
  logoutButtonHeader: { padding: 4 },
  headerTitle: { color: '#111827', fontSize: 18, fontWeight: '700' },
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 42 },
  subtitle: { color: '#6B7280', fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 24 },
  rejectedBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    padding: 14,
    marginBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rejectedText: { color: '#B91C1C', fontSize: 13, lineHeight: 19, flex: 1 },
  fieldBlock: { marginBottom: 22 },
  label: { color: '#374151', fontSize: 14, fontWeight: '700', marginBottom: 9 },
  uploadBox: {
    height: 158,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B9C5FF',
    backgroundColor: '#F7F8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  uploadTitle: { color: '#111827', fontSize: 14, fontWeight: '700' },
  uploadHint: { color: '#9CA3AF', fontSize: 11, marginTop: 4 },
  uploadedCard: { borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', padding: 12, backgroundColor: '#FFFFFF' },
  fileRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F4F7FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  fileName: { flex: 1, color: '#111827', fontSize: 13, fontWeight: '700' },
  removeButton: { backgroundColor: '#FEF2F2', borderRadius: 20, padding: 8 },
  replaceButton: { backgroundColor: '#EEF2FF', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  replaceText: { color: '#4A43EC', fontSize: 12, fontWeight: '700' },
  previewButton: {
    width: '100%',
    height: 210,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { width: '100%', height: '100%' },
  previewHint: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
  },
  previewHintText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  inputGroup: { marginBottom: 20 },
  input: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 11,
    color: '#111827',
    fontSize: 15,
    backgroundColor: '#FFFFFF',
  },
  submitButton: { backgroundColor: '#4A43EC', borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 4 },
  disabledButton: { opacity: 0.7 },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  statusContainer: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  statusIcon: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  statusTitle: { color: '#111827', fontSize: 22, fontWeight: '700', marginBottom: 10, textAlign: 'center' },
  statusMessage: { color: '#6B7280', fontSize: 14, lineHeight: 22, textAlign: 'center' },
  primaryButton: { minWidth: 190, borderRadius: 14, alignItems: 'center', paddingVertical: 15, paddingHorizontal: 22, marginTop: 30 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryButton: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 22 },
  secondaryButtonText: { color: '#EF4444', fontSize: 15, fontWeight: '600' },
});
