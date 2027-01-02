import { pickUpload } from "../../utils/pickUpload";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl,
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { authAPI, kycAPI } from '../../services/api';
import { logout } from '../../store/slices/authSlice';
import { isApprovedStatus, isReviewStatus, normalizeKycStatus, useKycAccess } from '../../components/KycAccessGate';
import { sanitizeS3Url } from '../../utils/s3ImageUrl';
import ImageLightbox from '../../components/ImageLightbox';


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

const statusMeta = {
  verified: {
    icon: 'check-decagram-outline',
    color: '#4A43EC',
    bg: '#EEECFF',
    title: 'Documents Approved',
    message: 'Your documents have been approved. You can continue using the Channel Partner dashboard.',
  },
  under_review: {
    icon: 'clock-outline',
    color: '#4A43EC',
    bg: '#EEECFF',
    title: 'Documents Under Review',
    message: 'Your documents have been submitted. App access will unlock after admin approval.',
  },
};

const UploadBox = ({ label, value, existingUrl, icon, onPress, onRemove, onPreview, useCamera, disabled }) => (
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
            <Pressable disabled={disabled} onPress={onRemove} style={styles.removeButton}>
              <Ionicons name="trash-outline" size={18} color="#DC2626" />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${label} full size`}
          onPress={() => onPreview?.(value?.uri || sanitizeS3Url(existingUrl))}
          style={styles.previewButton}
        >
          <Image source={{ uri: value?.uri || sanitizeS3Url(existingUrl) }} style={styles.preview} resizeMode="contain" />
          <View style={styles.previewHint}>
            <MaterialCommunityIcons name="magnify-plus-outline" size={15} color="#FFFFFF" />
            <Text style={styles.previewHintText}>View full size</Text>
          </View>
        </Pressable>
      </View>
    ) : (
      <Pressable disabled={disabled} onPress={onPress} style={styles.uploadBox}>
        <View style={styles.uploadIcon}>
          <MaterialCommunityIcons name={icon} size={28} color="#4A43EC" />
        </View>
        <Text style={styles.uploadTitle}>{useCamera ? 'Take Selfie or Upload' : 'Upload Image'}</Text>
        <Text style={styles.uploadHint}>JPG, PNG, or WEBP · Maximum 5 MB</Text>
      </Pressable>
    )}
  </View>
);

const KycSheetHero = ({ title, description, rejected = false }) => (
  <>
    <View style={styles.visualContainer}>
      <View style={styles.blueHeaderBg} />
      <View style={styles.handleBar} />
      <Image
        source={require('../../assets/images/kyc-sheet.png')}
        style={styles.illustrationImage}
        resizeMode="contain"
      />
    </View>
    <View style={styles.textContainer}>
      <Text style={[styles.heroTitle, rejected && styles.rejectedTitle]}>{title}</Text>
      <Text style={styles.heroDescription}>{description}</Text>
    </View>
  </>
);

export default function KycScreen() {
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  const { required } = useLocalSearchParams();
  const { result, readKyc, recordKyc, setReady, required: locked } = useKycAccess();
  const isRequired = locked || required === '1' || required === 'true';
  const token = useSelector(state => state.auth.isLoggedIn);
  const kyc = result?.data;
  const hasCachedKyc = Boolean(isRequired && result && !result.failed);
  const formScroll = useRef(null);
  const focusedField = useRef(null);
  const fieldOffsets = useRef({});
  const revealField = useCallback(() => {
    const y = fieldOffsets.current[focusedField.current];
    if (y != null) formScroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  }, []);
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', revealField);
    return () => subscription.remove();
  }, [revealField]);

  const focusField = (name) => {
    focusedField.current = name;
    if (Keyboard.isVisible()) revealField();
  };
  const blurField = (name) => {
    if (focusedField.current === name) focusedField.current = null;
  };

  const submittingRef = useRef(false);
  const [remoteKyc, setRemoteKyc] = useState(kyc || null);
  const [status, setStatus] = useState(normalizeKycStatus(kyc));
  const [rejectionReason, setRejectionReason] = useState(kyc?.rejection_reason || '');
  const [loadError, setLoadError] = useState('');
  const [fetchingKyc, setFetchingKyc] = useState(!hasCachedKyc);
  const [submitting, setSubmitting] = useState(false);
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [aadharFront, setAadharFront] = useState(null);
  const [panCard, setPanCard] = useState(null);
  const [aadharBack, setAadharBack] = useState(null);
  const [aadharNumber, setAadharNumber] = useState(kyc?.aadhar_number || '');
  const [panNumber, setPanNumber] = useState(kyc?.pan_number || '');
  const [previewImage, setPreviewImage] = useState(null);

  const [refreshing, setRefreshing] = useState(false);
  const applyKyc = useCallback((rawData, preserveDraft, deferApprovedStatus) => {
    const normalized = rawData || { verification_status: 'missing' };
    setRemoteKyc(normalized);
    if (!preserveDraft) {
      setAadharNumber(normalized.aadhar_number || '');
      setPanNumber(normalized.pan_number || '');
    }
    const rawStatus = normalizeKycStatus(normalized);
    if (!deferApprovedStatus || !isApprovedStatus(rawStatus)) setStatus(rawStatus);
    setRejectionReason(normalized.rejection_reason || '');
    recordKyc(normalized);
    return rawStatus;
  }, [recordKyc]);

  const showLoadError = useCallback(error => {
    setLoadError(typeof error === 'string' ? error : error?.message || 'Unable to load KYC documents. Please try again.');
  }, []);

  const loadKycStatus = async (preserveDraft = false, deferApprovedStatus = false) => {
    try {
      return applyKyc(await readKyc(), preserveDraft, deferApprovedStatus);
    } catch (error) {
      showLoadError(error);
      return null;
    } finally {
      setFetchingKyc(false);
    }
  };

  const refreshKycStatus = async (navigateHomeOnApproval = false) => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const refreshedStatus = await loadKycStatus(true, navigateHomeOnApproval);
      if (navigateHomeOnApproval && isApprovedStatus(refreshedStatus)) {
        router.replace('/(tabs)/home');
      }
    } finally {
      setRefreshing(false);
    }
  };
  const onRefresh = () => refreshKycStatus();
  const onRefreshStatus = () => refreshKycStatus(true);

  useEffect(() => {
    if (!token || hasCachedKyc) return;
    let active = true;
    readKyc().then(data => {
      if (active) {
        applyKyc(data);
        setFetchingKyc(false);
      }
    }).catch(error => {
      if (active) {
        showLoadError(error);
        setFetchingKyc(false);
      }
    });
    return () => { active = false; };
  }, [token, hasCachedKyc, readKyc, applyKyc, showLoadError]);

  const markKycRouteReady = useCallback(() => {
    requestAnimationFrame(() => setReady(true));
  }, [setReady]);

  const pickIdentityImage = async (setter) => {
    const result = await pickUpload({ allowsEditing: true, quality: 0.8 });
    if (!result.canceled && result.assets?.[0]) setter(result.assets[0]);
  };

  const pickImage = async (setter, useCamera = false) => {
    if (submittingRef.current) return;
    try {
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

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.fileSize > 5 * 1024 * 1024) {
          Alert.alert('Image Too Large', 'Please select an image smaller than 5 MB.');
          return;
        }
        setter(asset);
      }
    } catch (error) {
      Alert.alert('Unable to Open Photo', error.message || 'Please try again.');
    }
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
    if (submittingRef.current || !token) return;
    const cleanAadhaar = aadharNumber.replace(/\D/g, '');
    const cleanPan = panNumber.trim().toUpperCase();
    if ((!profilePhoto && !remoteKyc?.profile_photo_url) || (!aadharFront && !remoteKyc?.aadhar_front_url)
      || (!aadharBack && !remoteKyc?.aadhar_back_url) || (!panCard && !remoteKyc?.pan_card_url)) {
      Alert.alert('Incomplete Documents', 'Please upload profile photo, Aadhaar front, Aadhaar back, and PAN card.');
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
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const formData = new FormData();
      appendFile(formData, 'profile_photo', profilePhoto, 'profile-photo');
      appendFile(formData, 'aadhar_front', aadharFront, 'aadhar-front');
      appendFile(formData, 'aadhar_back', aadharBack, 'aadhar-back');
      appendFile(formData, 'pan_card', panCard, 'pan-card');
      formData.append('aadhar_number', cleanAadhaar);
      formData.append('pan_number', cleanPan);

      if (remoteKyc?.id) {
        await kycAPI.updateKyc(formData);
      } else {
        await kycAPI.uploadKyc(formData);
      }

      await kycAPI.submitKyc();
      const nextStatus = 'under_review';
      setRemoteKyc({ ...(remoteKyc || {}), verification_status: nextStatus });
      setStatus(nextStatus);
      recordKyc({ ...remoteKyc, verification_status: nextStatus });
      setRejectionReason('');
      setProfilePhoto(null);
      setAadharFront(null);
      setAadharBack(null);
      setPanCard(null);
      await loadKycStatus();
    } catch (error) {
      await loadKycStatus();
      const message = typeof error === 'string' ? error : error?.message;
      Alert.alert('Submission Failed', message || 'Unable to submit documents. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    await authAPI.logout();
    dispatch(logout());
    router.replace('/(auth)/login');
  };

  const handleBack = () => {
    if (submittingRef.current) return;
    if (isRequired || !isApprovedStatus(currentStatus)) {
      void signOut();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/home');
  };

  const currentStatus = String(status || '').toLowerCase();
  const showStatusOnly = isApprovedStatus(currentStatus) || isReviewStatus(currentStatus);
  const meta = isApprovedStatus(currentStatus) ? statusMeta.verified : statusMeta.under_review;
  const isRejected = currentStatus === 'rejected';

  if (!token) return <Redirect href="/(auth)/login" />;

  if (fetchingKyc) {
    return (
      <SafeAreaView onLayout={markKycRouteReady} style={styles.screen} edges={['top']}>
        <View style={[styles.sheet, styles.stateSheet]}>
          <View style={styles.sheetHandle} />
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color="#4A43EC" />
            <Text style={styles.loaderText}>Loading documents...</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView onLayout={markKycRouteReady} style={styles.screen} edges={['top']}>
        <StatusBar barStyle="dark-content" />
        <View style={[styles.sheet, styles.stateSheet]}>
          <View style={styles.sheetHandle} />
          <View style={styles.loadErrorContainer}>
            <MaterialCommunityIcons name="cloud-alert-outline" size={48} color="#DC2626" />
            <Text style={styles.loadErrorTitle}>Unable to load KYC documents</Text>
            <Text style={styles.loadErrorMessage}>{loadError}</Text>
            <Pressable
              onPress={() => {
                setFetchingKyc(true);
                setLoadError('');
                loadKycStatus();
              }}
              style={styles.retryButton}
            >
              <Text style={styles.primaryButtonText}>Retry</Text>
            </Pressable>
            {(isRequired || !isApprovedStatus(currentStatus)) && (
              <Pressable
                accessibilityRole="button"
                onPress={signOut}
                style={styles.errorLogoutButton}
              >
                <Text style={styles.errorLogoutText}>Log out</Text>
              </Pressable>
            )}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (isReviewStatus(currentStatus)) {
    return (
      <SafeAreaView onLayout={markKycRouteReady} style={styles.screen} edges={['top']}>
        <StatusBar barStyle="light-content" />
        <View style={styles.reviewOverlay}>
          <View style={[styles.sheet, styles.reviewSheet]}>
            <KycSheetHero
              title="KYC Submitted"
              description="Your KYC is submitted for admin review and will be approved within 24 hours. App access unlocks after approval."
            />
            <View style={[styles.submitFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
              <Pressable
                accessibilityRole="button"
                onPress={onRefreshStatus}
                disabled={refreshing}
                style={[styles.submitButton, refreshing && styles.disabledButton]}
              >
                {refreshing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitText}>Refresh Status</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleBack}
                disabled={refreshing}
                style={styles.logoutButton}
              >
                <Text style={styles.logoutText}>Log out</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (showStatusOnly) {
    return (
      <SafeAreaView onLayout={markKycRouteReady} style={styles.screen} edges={['top']}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.statusNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isRequired || !isApprovedStatus(currentStatus) ? 'Log out' : 'Go back'}
              onPress={handleBack}
              style={styles.headerBackButton}
              hitSlop={12}
            >
              <Ionicons
                name={isRequired || !isApprovedStatus(currentStatus) ? 'log-out-outline' : 'arrow-back'}
                size={22}
                color="#111827"
              />
            </Pressable>
            {isApprovedStatus(currentStatus) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue"
                onPress={() => router.replace('/(tabs)/home')}
                style={styles.statusContinueButton}
              >
                <Text style={styles.statusContinueText}>Continue</Text>
              </Pressable>
            )}
          </View>
          <ScrollView
            contentContainerStyle={[styles.statusContainer, { paddingBottom: Math.max(insets.bottom, 36) }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#4A43EC"]} tintColor="#4A43EC" />}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.statusHeader}>
              <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                <View style={[styles.statusDot, { backgroundColor: meta.color }]} />
                <Text style={[styles.statusBadgeText, { color: meta.color }]}>{isApprovedStatus(currentStatus) ? 'Approved' : 'Under review'}</Text>
              </View>
              <Text style={styles.statusTitle}>{meta.title}</Text>
              <Text style={styles.statusMessage}>{meta.message}</Text>
            </View>
            <View style={styles.statusDocuments}>
              <Text style={styles.label}>Submitted Documents</Text>
              <UploadBox disabled label="Profile Photo / Selfie" existingUrl={remoteKyc?.profile_photo_url} onPreview={setPreviewImage} useCamera />
              <UploadBox disabled label="Aadhaar Front" existingUrl={remoteKyc?.aadhar_front_url} onPreview={setPreviewImage} />
              <UploadBox disabled label="Aadhaar Back" existingUrl={remoteKyc?.aadhar_back_url} onPreview={setPreviewImage} />
              <UploadBox disabled label="PAN Card" existingUrl={remoteKyc?.pan_card_url} onPreview={setPreviewImage} />
            </View>
          </ScrollView>
        </View>
        <ImageLightbox
          visible={Boolean(previewImage)}
          images={previewImage ? [previewImage] : []}
          onClose={() => setPreviewImage(null)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView onLayout={markKycRouteReady} style={styles.screen} edges={['top']}>
      <StatusBar barStyle="light-content" />
      <View style={styles.sheet}>
        <KeyboardAvoidingView behavior="padding" style={styles.flex}>
          <ScrollView
            ref={formScroll}
            style={styles.flex}
            onLayout={revealField}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#4A43EC"]} tintColor="#4A43EC" />}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <KycSheetHero
              title={isRejected ? 'KYC Rejected' : 'Please Complete Your KYC'}
              description={isRejected
                ? (rejectionReason
                  ? `Reason: ${rejectionReason}. Please update and re-submit your documents.`
                  : 'Your documents did not meet the requirements. Please re-upload valid documents.')
                : 'Complete your KYC to start uploading your property and reach potential buyers.'}
              rejected={isRejected}
            />

            <View style={styles.content}>
              <UploadBox
                disabled={submitting}
                label="Profile Photo / Selfie"
                value={profilePhoto}
                existingUrl={remoteKyc?.profile_photo_url}
                icon="camera-outline"
                useCamera
                onPress={pickSelfie}
                onRemove={() => setProfilePhoto(null)}
                onPreview={setPreviewImage}
              />
              <UploadBox
                disabled={submitting}
                label="Aadhaar Front"
                value={aadharFront}
                existingUrl={remoteKyc?.aadhar_front_url}
                icon="cloud-upload-outline"
                onPress={() => pickIdentityImage(setAadharFront)}
                onRemove={() => setAadharFront(null)}
                onPreview={setPreviewImage}
              />
              <UploadBox
                disabled={submitting}
                label="Aadhaar Back"
                value={aadharBack}
                existingUrl={remoteKyc?.aadhar_back_url}
                icon="cloud-upload-outline"
                onPress={() => pickIdentityImage(setAadharBack)}
                onRemove={() => setAadharBack(null)}
                onPreview={setPreviewImage}
              />
              <UploadBox
                disabled={submitting}
                label="PAN Card"
                value={panCard}
                existingUrl={remoteKyc?.pan_card_url}
                icon="card-account-details-outline"
                onPress={() => pickIdentityImage(setPanCard)}
                onRemove={() => setPanCard(null)}
                onPreview={setPreviewImage}
              />
            </View>
            <View style={styles.inputGroup} onLayout={event => { fieldOffsets.current.aadhar = event.nativeEvent.layout.y; }}>
              <Text style={styles.label}>Aadhaar Number</Text>
              <TextInput onFocus={() => focusField('aadhar')} onBlur={() => blurField('aadhar')} value={aadharNumber} editable={!submitting}
                onChangeText={(value) => setAadharNumber(value.replace(/\D/g, '').slice(0, 12))}
                keyboardType="number-pad" maxLength={12} underlineColorAndroid="transparent"
                placeholder="Enter 12-digit Aadhaar number" placeholderTextColor="#9CA3AF" style={styles.input} />
            </View>
            <View style={styles.inputGroup} onLayout={event => { fieldOffsets.current.pan = event.nativeEvent.layout.y; }}>
              <Text style={styles.label}>PAN Number</Text>
              <TextInput onFocus={() => focusField('pan')} onBlur={() => blurField('pan')} value={panNumber} editable={!submitting}
                onChangeText={(value) => setPanNumber(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                autoCapitalize="characters" maxLength={10} underlineColorAndroid="transparent"
                placeholder="ABCDE1234F" placeholderTextColor="#9CA3AF" style={styles.input} />
            </View>
            <View style={[styles.submitFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
              <Pressable
                onPress={handleSubmit}
                disabled={submitting}
                style={[styles.submitButton, submitting && styles.disabledButton]}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitText}>{isRejected ? 'Re-submit Documents' : 'Submit Documents'}</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleBack}
                disabled={submitting}
                style={styles.logoutButton}
              >
                <Text style={styles.logoutText}>Log out</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
      <ImageLightbox
        visible={Boolean(previewImage)}
        images={previewImage ? [previewImage] : []}
        onClose={() => setPreviewImage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#202A3A' },
  sheet: {
    flex: 1,
    marginTop: 14,
    marginHorizontal: 5,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: 'hidden',
  },
  reviewOverlay: { flex: 1, justifyContent: 'flex-end' },
  reviewSheet: { flex: 0, marginTop: 0 },
  stateSheet: { borderBottomLeftRadius: 26, borderBottomRightRadius: 26 },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginTop: 10,
    marginBottom: 4,
  },
  visualContainer: {
    width: '100%',
    height: 280,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  blueHeaderBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 48,
    backgroundColor: '#4A43EC',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  handleBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    position: 'absolute',
    top: 13,
    zIndex: 1,
  },
  illustrationImage: {
    width: '76%',
    height: 245,
    marginTop: 34,
    alignSelf: 'center',
  },
  textContainer: {
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 7,
    textAlign: 'center',
    fontFamily: 'Lato-Bold',
    letterSpacing: -0.3,
  },
  rejectedTitle: { color: '#DC2626' },
  heroDescription: {
    fontSize: 13,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 19,
    fontFamily: 'Lato-Regular',
    paddingHorizontal: 8,
  },
  loaderContainer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loaderText: { color: '#6B7280', fontSize: 14, marginTop: 12 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerSpacer: { width: 40 },
  headerBackButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#111827', fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 22, paddingTop: 18 },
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
  inputGroup: { marginHorizontal: 22, marginBottom: 20 },
  input: {
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 18 : 11,
    color: '#111827', fontSize: 15, backgroundColor: '#FFFFFF',
  },
  submitFooter: {
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  logoutButton: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  logoutText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'Lato-Bold',
  },
  submitButton: { backgroundColor: '#4A43EC', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  disabledButton: { opacity: 0.7 },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  loadErrorContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  loadErrorTitle: { color: '#111827', fontSize: 18, fontWeight: '700', marginTop: 16, textAlign: 'center' },
  loadErrorMessage: { color: '#6B7280', fontSize: 14, lineHeight: 21, marginTop: 8, textAlign: 'center' },
  retryButton: { backgroundColor: '#4A43EC', borderRadius: 14, alignItems: 'center', paddingVertical: 15, paddingHorizontal: 34, marginTop: 24 },
  statusNav: { height: 52, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  statusContinueButton: { backgroundColor: '#4A43EC', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  statusContinueText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  errorLogoutButton: {
    marginTop: 12,
    paddingVertical: 12,
  },
  errorLogoutText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '700',
  },
  statusContainer: { flexGrow: 1, backgroundColor: '#FFFFFF', paddingHorizontal: 22, paddingTop: 18, paddingBottom: 36 },
  statusHeader: { alignItems: 'center', paddingHorizontal: 8 },
  statusDocuments: { width: '100%', marginTop: 28 },
  statusBadge: { height: 30, borderRadius: 15, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, marginBottom: 14 },
  statusDot: { width: 7, height: 7, borderRadius: 4, marginRight: 7 },
  statusBadgeText: { fontSize: 12, fontWeight: '700' },
  statusTitle: { color: '#111827', fontSize: 22, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  statusMessage: { color: '#6B7280', fontSize: 14, lineHeight: 22, textAlign: 'center' },
});
