import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Button, Header, Screen, toast } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { ProfileFields, cleanProfile, type Profile } from './ProfileFields';

export default function CardEditScreen() {
  const navigation = useNavigation<any>();
  const [profile, setProfile] = useState<Profile>(() => {
    const s = useSettingsStore.getState();
    return { businessName: s.businessName, ownerName: s.ownerName, phone: s.phone, address: s.address };
  });
  const [nameError, setNameError] = useState('');

  const save = () => {
    const clean = cleanProfile(profile);
    if (!clean.businessName) {
      setNameError('اسم النشاط مطلوب');
      haptic('error');
      return;
    }
    useSettingsStore.getState().update(clean);
    haptic('success');
    toast('تم حفظ البطاقة');
    navigation.goBack();
  };

  return (
    <Screen scroll>
      <Header title="تعديل البطاقة" />
      <View style={styles.body}>
        <ProfileFields
          value={profile}
          nameError={nameError || undefined}
          onChange={(patch) => {
            setProfile((p) => ({ ...p, ...patch }));
            if (patch.businessName !== undefined) setNameError('');
          }}
        />
        <Button title="حفظ" icon="checkmark" onPress={save} style={styles.save} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg },
  save: { marginTop: spacing.xl },
});
