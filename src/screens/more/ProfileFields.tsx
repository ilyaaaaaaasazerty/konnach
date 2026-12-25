import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Input } from '../../components/ui';
import { spacing } from '../../theme';

export type Profile = { businessName: string; ownerName: string; phone: string; address: string };

type Props = { value: Profile; onChange: (patch: Partial<Profile>) => void; nameError?: string };

/** The four business-profile inputs, shared by the card editor and the settings screen. */
export function ProfileFields({ value, onChange, nameError }: Props) {
  return (
    <View style={styles.wrap}>
      <Input
        label="اسم النشاط التجاري"
        placeholder="مثال: بقالة الأمل"
        value={value.businessName}
        onChangeText={(businessName) => onChange({ businessName })}
        error={nameError}
      />
      <Input
        label="اسم صاحب النشاط"
        placeholder="الاسم واللقب"
        value={value.ownerName}
        onChangeText={(ownerName) => onChange({ ownerName })}
      />
      <Input
        label="رقم الهاتف"
        placeholder="0550 00 00 00"
        keyboardType="phone-pad"
        value={value.phone}
        onChangeText={(phone) => onChange({ phone })}
      />
      <Input
        label="العنوان"
        placeholder="الحي، المدينة"
        value={value.address}
        onChangeText={(address) => onChange({ address })}
      />
    </View>
  );
}

export function cleanProfile(p: Profile): Profile {
  return {
    businessName: p.businessName.trim(),
    ownerName: p.ownerName.trim(),
    phone: p.phone.trim(),
    address: p.address.trim(),
  };
}

const styles = StyleSheet.create({ wrap: { gap: spacing.md } });
