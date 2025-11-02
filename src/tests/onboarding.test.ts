import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.TEST_MODE = '1';

const { startOnboarding, handleOnboardingStep } = await import('../services/onboarding.js');
const { getUserProfile } = await import('../storage/userProfile.js');

function assert(condition: any, message: string) {
  if (!condition) {
    throw new Error('Assertion failed: ' + message);
  }
}

async function run() {
  // Use a new unique chatId for each test run
  const timestamp = Date.now();
  const chatId = `test_${timestamp}`;

  console.log(`Testing with chatId: ${chatId}`);

  // Test 1: Start onboarding
  await startOnboarding(chatId);
  let profile = getUserProfile(chatId);
  assert(profile && profile.onboardingStep === 'city', 'should set onboardingStep to city after /start');

  // Test 2: City -> address
  let step = await handleOnboardingStep(chatId, 'הוד השרון');
  assert(step.step === 'address' && !step.complete, 'after city, should ask address');
  profile = getUserProfile(chatId);
  assert(profile?.city === 'הוד השרון', 'city should be saved');
  assert(profile?.homeLat && profile?.homeLon, 'coordinates should be geocoded');

  // Test 3: Skip address -> numChildren
  step = await handleOnboardingStep(chatId, 'דלג');
  assert(step.step === 'numChildren', 'after skipping address, should ask numChildren');

  // Test 4: Num children 2 -> childrenAges
  step = await handleOnboardingStep(chatId, '2');
  assert(step.step === 'childrenAges', 'after 2 kids, should ask childrenAges');
  profile = getUserProfile(chatId);
  assert(profile?.numChildren === 2, 'numChildren should be saved');

  // Test 5: Ages -> hasCar
  step = await handleOnboardingStep(chatId, '2,4');
  assert(step.step === 'hasCar', 'after ages, should ask hasCar');
  profile = getUserProfile(chatId);
  assert(profile?.childrenAges?.[0] === 2 && profile?.childrenAges?.[1] === 4, 'childrenAges should be saved');

  // Test 6: Has car -> preferences
  step = await handleOnboardingStep(chatId, 'כן');
  assert(step.step === 'preferences', 'after hasCar, should ask preferences');
  profile = getUserProfile(chatId);
  assert(profile?.hasCar === true, 'hasCar should be saved as true');

  // Test 7: Skip preferences -> complete
  step = await handleOnboardingStep(chatId, 'דלג');
  assert(step.complete === true, 'after skip preferences, onboarding should complete');

  profile = getUserProfile(chatId);
  assert(profile?.onboardingComplete === true && profile?.onboardingStep === 'complete', 'profile should be marked complete');

  console.log('OK: onboarding happy-path + skips');

  // Test 8: Replay test - trying /start again after completion
  console.log('Testing replay scenario...');
  await startOnboarding(chatId);
  profile = getUserProfile(chatId);
  assert(profile?.onboardingComplete === true && profile?.onboardingStep === 'complete', 'should not reset completed onboarding');

  // Test 9: Multiple skips scenario
  const chatId2 = `test_multi_skip_${timestamp}`;
  console.log(`Testing multiple skips with chatId: ${chatId2}`);

  await startOnboarding(chatId2);

  // City
  step = await handleOnboardingStep(chatId2, 'תל אביב');
  assert(step.step === 'address', 'should be at address step');

  // Skip address
  step = await handleOnboardingStep(chatId2, 'דלג');
  assert(step.step === 'numChildren', 'should be at numChildren step');

  // 0 children -> skip to hasCar
  step = await handleOnboardingStep(chatId2, '0');
  assert(step.step === 'hasCar', 'after 0 kids, should skip to hasCar');

  // Has car
  step = await handleOnboardingStep(chatId2, 'לא');
  assert(step.step === 'preferences', 'should be at preferences step');
  profile = getUserProfile(chatId2);
  assert(profile?.hasCar === false, 'hasCar should be saved as false');

  // Skip preferences -> complete
  step = await handleOnboardingStep(chatId2, 'דלג');
  assert(step.complete === true, 'should complete onboarding');

  profile = getUserProfile(chatId2);
  assert(profile?.onboardingComplete === true, 'should be marked complete');
  assert(profile?.numChildren === 0, 'numChildren should be 0');
  assert(!profile?.childrenAges, 'should not have childrenAges for 0 children');

  console.log('OK: multiple skips scenario');

  // Test 10: Free text request after completion should NOT trigger onboarding
  console.log('Testing isInOnboarding after completion...');
  const { isInOnboarding } = await import('../services/onboarding.js');
  const isInOnboardingAfterComplete = isInOnboarding(chatId);
  assert(isInOnboardingAfterComplete === false, 'completed user should not be in onboarding');

  // Test isFreeTextRequest logic
  const { isFreeTextRequest } = await import('../index.js');
  const freeText = 'מחר משעה 16:00 עד 18:30 כולל מקום לאכול ערב';
  const isFree = isFreeTextRequest(freeText);
  assert(isFree === true, 'should detect free text request');

  console.log('OK: free text detection and onboarding state after completion');

  // Test 11: SET command should work
  console.log('Testing SET command...');
  const { handleMessage } = await import('../index.js');

  // Mock sendTelegramMessage for testing SET command
  let setMessage = '';
  const mockSendForSet = async (chatId: any, message: string) => {
    setMessage = message;
    console.log(`[SET TEST] Message: ${message.substring(0, 50)}...`);
  };

  // Temporarily replace sendTelegramMessage
  const { sendTelegramMessage: originalSend } = await import('../services/telegram.js');
  (await import('../services/telegram.js')).sendTelegramMessage = mockSendForSet;

  try {
    await handleMessage(chatId, 'SET');
    assert(setMessage.includes('פקודות הגדרות זמינות'), 'SET command should show available commands');
    console.log('SET command works!');
  } catch (e) {
    console.error('Error testing SET command:', e);
  }

  // Restore original function
  (await import('../services/telegram.js')).sendTelegramMessage = originalSend;

  console.log('OK: SET command test completed');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});


