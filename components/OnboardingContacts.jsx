import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, Modal, FlatList } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { updateStep1 } from '../store/slices/projectSlice';
import { leadsAPI, projectMembersAPI } from '../services/api';

const PEOPLE = [
    { key: 'builder', label: 'Builder / Marketing Name', phoneLabel: 'Builder / Marketing Mobile', name: 'contactPersonName', phone: 'contactPersonContact', token: 'builderVerifiedToken', accountId: 'builderUserId' },
    { key: 'responsible', label: 'Responsible Person', name: 'responsiblePersonName', phone: 'responsiblePersonContact', token: 'responsibleVerifiedToken', accountId: 'responsibleUserId' },
];
export default function OnboardingContacts({ errors = {} }) {
    const dispatch = useDispatch();
    const step1 = useSelector(state => state.project.step1);
    const [busy, setBusy] = useState({});
    const [selector, setSelector] = useState(false);
    const [selectorPerson, setSelectorPerson] = useState(null);
    const [accounts, setAccounts] = useState([]);
    const [query, setQuery] = useState('');
    const [loadingAccounts, setLoadingAccounts] = useState(false);
    const update = values => dispatch(updateStep1(values));
    const lookup = async (person, phone) => {
        try {
            const response = await projectMembersAPI.getAssignableUsers('project_developer', phone);
            const account = (response.data?.data || []).find(user => String(user.phone || '').replace(/\D/g, '').slice(-10) === phone);
            if (account) update({ [person.name]: `${account.first_name} ${account.last_name || ''}`.trim() });
        } catch { /* OTP verification and server-side account checks remain authoritative. */ }
    };
    const request = async (person, verify = false) => {
        if (busy[person.key]) return;
        const phone = step1[person.phone] || '';
        if (!/^\d{10}$/.test(phone)) return Alert.alert('Invalid number', 'Enter a valid 10-digit mobile number.');
        const otpKey = `${person.key}Otp`;
        const otp = step1[otpKey] || {};
        setBusy(value => ({ ...value, [person.key]: true }));
        try {
            if (verify) {
                if (!/^\d{6}$/.test(otp.code || '')) throw new Error('Enter the 6-digit OTP.');
                const result = await leadsAPI.verifyContactOtp(otp.otpToken, otp.code);
                update({ [person.token]: result.verified_token });
            } else {
                if (step1[person.accountId]) {
                    return;
                }
                const existingResponse = await projectMembersAPI.getAssignableUsers('project_developer', phone);
                const existingAccount = (existingResponse.data?.data || []).find(user =>
                    String(user.phone || '').replace(/\D/g, '').slice(-10) === phone
                );
                if (existingAccount) {
                    const name = `${existingAccount.first_name} ${existingAccount.last_name || ''}`.trim();
                    Alert.alert(
                        'Number already exists',
                        `This number belongs to existing account ${name}. Select the existing person instead.`,
                        [
                            {
                                text: 'Select Existing Person',
                                onPress: () => openAccounts(person, phone),
                            },
                            { text: 'Cancel', style: 'cancel' },
                        ]
                    );
                    return;
                }
                const result = await leadsAPI.sendContactOtp(phone);
                update({ [otpKey]: { sent: true, otpToken: result.otp_token, code: '' }, [person.token]: null });
            }
        } catch (error) {
            Alert.alert(verify ? 'Verification failed' : 'OTP failed', error?.response?.data?.message || error.message || 'Please try again.');
        } finally { setBusy(value => ({ ...value, [person.key]: false })); }
    };
    const openAccounts = async (person, search = '') => {
        setSelectorPerson(person);
        setSelector(true);
        setQuery(search);
        setLoadingAccounts(true);
        try {
            const response = await projectMembersAPI.getAssignableUsers('project_developer', '', 'all');
            setAccounts(response.data?.data || []);
        } catch { Alert.alert('Could not load developers', 'Please try again.'); }
        finally { setLoadingAccounts(false); }
    };
    return (
        <View style={{ gap: 20 }}>
            <Text className="text-xs text-gray-500 font-lato">Both people must verify their numbers. Builder accounts are created or linked when you save this step.</Text>
            {PEOPLE.map(person => {
                const otpKey = `${person.key}Otp`;
                const otp = step1[otpKey] || {};
                const verified = Boolean(step1[person.token] || step1[person.accountId]);
                return (
                    <View key={person.key}>
                        <View className="flex-row items-center justify-between mb-1.5">
                            <Text className="text-xs font-lato-bold text-black">{person.label} *</Text>
                            <TouchableOpacity
                                onPress={() => openAccounts(person)}
                                className="h-11 justify-center rounded-xl border border-[#4A43EC] bg-white px-3"
                            >
                                <Text className="text-[11px] font-lato-bold text-[#4A43EC]">Select Existing</Text>
                            </TouchableOpacity>
                        </View>
                        <TextInput value={step1[person.name] || ''} editable={!busy[person.key]} onChangeText={value => update({ [person.name]: value, [person.accountId]: null })}
                            placeholder="Full name" placeholderTextColor="#9CA3AF" className="h-12 rounded-xl border border-gray-200 bg-white px-4 text-[13px] font-lato text-gray-800" />
                        {errors[person.name] && <Text className="text-[11px] text-red-500 mt-1">{errors[person.name]}</Text>}
                        <Text className="mt-2 mb-1.5 text-xs font-lato-bold text-black">{person.phoneLabel || `${person.label} Mobile`} *</Text>
                        <View className="h-12 flex-row items-center rounded-xl border border-gray-200 px-4">
                            <Text className="mr-2 border-r border-gray-200 pr-3 text-[13px] text-gray-700">+91</Text>
                            <TextInput value={step1[person.phone] || ''} editable={!busy[person.key]} keyboardType="phone-pad" maxLength={10} placeholder="eg. 7867986757" placeholderTextColor="#9CA3AF"
                                onChangeText={value => {
                                    const phone = value.replace(/\D/g, '').slice(0, 10);
                                    update({ [person.phone]: phone, [person.token]: null, [person.accountId]: null, [otpKey]: {} });
                                    if (phone.length === 10) lookup(person, phone);
                                }} className="flex-1 text-[13px] font-lato text-gray-800" />
                        </View>
                        {errors[person.phone] && <Text className="text-[11px] text-red-500 mt-1">{errors[person.phone]}</Text>}
                        {errors[person.token] && !verified && <Text className="text-[11px] text-red-500 mt-1">{errors[person.token]}</Text>}
                        <View className="mt-3 flex-row items-center" style={{ gap: 8 }}>
                            {otp.sent && !verified && <TextInput value={otp.code || ''} onChangeText={code => update({ [otpKey]: { ...otp, code: code.replace(/\D/g, '') } })}
                                editable={!busy[person.key]} placeholder="6-digit OTP" keyboardType="number-pad" maxLength={6} className="h-11 flex-1 rounded-xl border border-gray-200 px-3 text-[13px]" />}
                            <TouchableOpacity disabled={busy[person.key] || verified} onPress={() => request(person, Boolean(otp.sent))} className={`h-11 justify-center rounded-xl px-4 ${verified ? 'bg-green-100' : 'bg-[#4A43EC]'}`}>
                                {busy[person.key] ? <ActivityIndicator color="white" /> : <Text className={`text-xs font-lato-bold ${verified ? 'text-green-700' : 'text-white'}`}>{verified ? 'Verified' : otp.sent ? 'Verify OTP' : 'Send OTP'}</Text>}
                            </TouchableOpacity>
                        </View>
                        {otp.sent && !verified && <TouchableOpacity disabled={busy[person.key]} onPress={() => request(person)} className="self-start py-2" hitSlop={8}><Text className="text-[11px] font-lato-bold text-[#4A43EC]">Resend OTP</Text></TouchableOpacity>}
                    </View>
                );
            })}
            <Modal visible={selector} onRequestClose={() => setSelector(false)} animationType="slide">
                <View className="flex-1 bg-white px-5 pt-12">
                    <TouchableOpacity onPress={() => setSelector(false)} className="h-11 min-w-[72px] self-end items-center justify-center rounded-xl border border-gray-200 px-4"><Text className="font-lato-bold text-[#4A43EC]">Close</Text></TouchableOpacity>
                    <Text className="text-lg font-lato-bold mb-3">
                        {selectorPerson?.key === 'responsible' ? 'Select Existing Responsible Person' : 'Select Existing Builder / Marketing'}
                    </Text>
                    <TextInput value={query} onChangeText={setQuery} placeholder="Search name or mobile" className="h-12 rounded-xl border border-gray-200 px-3 mb-3" />
                    {loadingAccounts ? <ActivityIndicator /> : <FlatList data={accounts.filter(account => `${account.first_name} ${account.last_name} ${account.phone}`.toLowerCase().includes(query.toLowerCase()))} keyExtractor={item => item.id}
                        ListEmptyComponent={<Text className="text-gray-500">No developers found.</Text>}
                        renderItem={({ item }) => <TouchableOpacity className="border-b border-gray-100 py-4" onPress={() => {
                            if (!selectorPerson) {
                                setSelector(false);
                                return;
                            }
                            const name = `${item.first_name} ${item.last_name || ''}`.trim();
                            const phone = String(item.phone || '').replace(/\D/g, '').slice(-10);
                            const values = selectorPerson.key === 'builder'
                                ? { contactPersonName: name, contactPersonContact: phone, builderUserId: item.id, builderVerifiedToken: null, builderOtp: {} }
                                : { responsiblePersonName: name, responsiblePersonContact: phone, responsibleUserId: item.id, responsibleVerifiedToken: null, responsibleOtp: {} };
                            update(values);
                            setSelector(false);
                        }}><Text className="font-lato-bold">{item.first_name} {item.last_name}</Text><Text>{item.phone}</Text></TouchableOpacity>} />}
                </View>
            </Modal>
        </View>
    );
}
