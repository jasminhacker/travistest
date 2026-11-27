import {keyOfElement} from './buttons';
import {loadFingerprint, state} from './update';
import {localStorageSet, warningToastWithBar, errorToast} from '../base';

/** Adds handlers to buttons that are visible when voting is enabled. */
export function onReady() {
  // Use a token bucket implementation to allow 10 Votes per minute.
  const maxTokens = 10;
  let currentTokens = maxTokens;
  const bucketLifetime = 30000; // half a minute
  let currentBucket = Date.now();

  /** Makes sure that voting does not occur too often.
   * @return {boolean} whether voting is allowed. */
  function canVote() {
    const now = Date.now();
    const timePassed = now - currentBucket;
    if (timePassed > bucketLifetime) {
      currentBucket = now;
      currentTokens = maxTokens - 1;
      return true;
    }

    if (currentTokens > 0) {
      currentTokens--;
      return true;
    }

    const ratio = (bucketLifetime - timePassed) / bucketLifetime;
    warningToastWithBar('You\'re doing that too often');
    $('#vote-timeout-bar').css('transition', 'none');
    $('#vote-timeout-bar').css('width', ratio * 100 + '%');
    $('#vote-timeout-bar')[0].offsetHeight;
    $('#vote-timeout-bar').css({
      'transition': 'width ' + ratio * bucketLifetime / 1000 + 's linear',
      'width': '0%',
    });
    return false;
  }

  /** Vote for a song.
   * @param {HTMLElement} button the button that was pressed to vote
   * @param {number} key the key of the voted song
   * @param {number} amount the amount of votes, from -2 to +2. */
  async function vote(button, key, amount) {
    const body = {
      key: key,
      amount: amount,
    }
    if (loadFingerprint !== null) {
      body["fingerprint"] = await loadFingerprint;
    }
    return $.post(urls['musiq']['vote'], body);
  }

  $('#content').on('click tap', '.vote-up, .vote-down', async function() {
    if (!canVote()) return;

    const button = $(this);
    const upvote = button.parent().children('.vote-up');
    const downvote = button.parent().children('.vote-down');
    const upvoteClicked = button.hasClass('vote-up');
    let votes = button.closest('.queue-entry').find('.queue-index');
    if (votes.length == 0) {
      votes = button.siblings('#current-song-votes');
    }

    let key;
    if (button.closest('#current-song-card').length > 0) {
      if (state?.currentSong == null) return;
      key = state.currentSong.queueKey;
    } else {
      key = keyOfElement(button);
    }
    if (key == -1) return;
    const voteKey = `vote-${key}`;

    // states buttons
    // +1     ^ -
    //  0     - -
    // -1     - v
    // transition table
    //     ^  v
    // +1  0 -1
    //  0 +1 -1
    // -1 +1  0

    let stateBefore, stateAfter;
    if (upvote.hasClass('pressed')) {
      stateBefore = 1;
      stateAfter = upvoteClicked ? 0 : -1;
    } else if (downvote.hasClass('pressed')) {
      stateBefore = -1;
      stateAfter = upvoteClicked ? 1 : 0;
    } else {
      stateBefore = 0;
      stateAfter = upvoteClicked ? 1 : -1;
    }

    const amount = stateAfter - stateBefore;

    function applyState(voteState) {
      if (voteState == 1) {
        upvote.addClass('pressed');
        downvote.removeClass('pressed');
      } else if (voteState == 0) {
        upvote.removeClass('pressed');
        downvote.removeClass('pressed');
      } else if (voteState == -1) {
        upvote.removeClass('pressed');
        downvote.addClass('pressed');
      }
    }

    // update state optimistically and undo change in failure case
    applyState(stateAfter);
    votes.text(parseInt(votes.text()) + amount);
    // localStorage *needs* to be set before the vote request is sent
    // so a state update does not use a wrong local storage
    localStorageSet(voteKey, stateAfter.toString(), 1);
    try {
      await vote(button, key, amount);
    } catch (error) {
      errorToast(error.responseText);
      applyState(stateBefore);
      localStorageSet(voteKey, stateBefore.toString(), 1);
      votes.text(parseInt(votes.text()) - amount);
    }
  });
}

$(document).ready(() => {
  if (!window.location.pathname.endsWith('musiq/')) {
    return;
  }
  onReady();
});
