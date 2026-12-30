// fork: people-tags (fork-only file)
import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { Paragraph } from '@actual-app/components/paragraph';
import { styles } from '@actual-app/components/styles';
import { View } from '@actual-app/components/view';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import type { Modal as ModalType } from '#modals/modalsSlice';

type PeopleRenameConfirmModalProps = Extract<
  ModalType,
  { name: 'people-rename-confirm' }
>['options'];

export function PeopleRenameConfirmModal({
  oldHandle,
  newHandle,
  count,
  onConfirm,
}: PeopleRenameConfirmModalProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const narrowButtonStyle = isNarrowWidth
    ? { height: styles.mobileMinHeight }
    : {};

  return (
    <Modal name="people-rename-confirm">
      {({ state }) => (
        <>
          <ModalHeader
            title={t('Update {{count}} transactions?', { count })}
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ lineHeight: 1.5 }}>
            <Paragraph>
              {t(
                'Notes that mention @{{oldHandle}} will change to @{{newHandle}}. You can undo this.',
                { oldHandle, newHandle },
              )}
            </Paragraph>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button
                style={{ marginRight: 10, ...narrowButtonStyle }}
                onPress={() => state.close()}
              >
                <Trans>Cancel</Trans>
              </Button>
              <InitialFocus>
                <Button
                  variant="primary"
                  style={narrowButtonStyle}
                  onPress={() => {
                    onConfirm();
                    state.close();
                  }}
                >
                  <Trans>Update</Trans>
                </Button>
              </InitialFocus>
            </View>
          </View>
        </>
      )}
    </Modal>
  );
}
