package com.example.snapget.core.designsystem.component.sheet

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.snapget.core.designsystem.skin.SkinTheme

/**
 * O nhap ma ket ban trong sheet ban be (ngay duoi pill "Add new friend"): nhan ma tho
 * hoac ca link moi dan vao. Bam "Add" / phim Done -> [onSubmit] (sheet cha mo dialog xac nhan).
 * [enabled] = false khi da du so ban toi da.
 */
@Composable
fun InviteCodeField(
    code: String,
    onCodeChange: (String) -> Unit,
    onSubmit: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    isLoading: Boolean = false,
) {
    val focusManager = LocalFocusManager.current
    val canSubmit = enabled && !isLoading && code.isNotBlank()
    val submit = {
        if (canSubmit) {
            focusManager.clearFocus()
            onSubmit()
        }
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(SkinTheme.shapes.image)
            .background(SkinTheme.colors.surface)
            .padding(start = 14.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Outlined.Tag,
            contentDescription = null,
            tint = SkinTheme.colors.onSurfaceVariant,
            modifier = Modifier.size(20.dp),
        )
        BasicTextField(
            value = code,
            onValueChange = onCodeChange,
            enabled = enabled && !isLoading,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = SkinTheme.colors.textPrimary),
            cursorBrush = SolidColor(SkinTheme.colors.textPrimary),
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.None,
                autoCorrectEnabled = false,
                keyboardType = KeyboardType.Ascii,
                imeAction = ImeAction.Done,
            ),
            keyboardActions = KeyboardActions(onDone = { submit() }),
            modifier = Modifier
                .weight(1f)
                .semantics { contentDescription = "Friend's invite code" },
            decorationBox = { innerTextField ->
                Box(
                    modifier = Modifier.heightIn(min = 48.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    if (code.isEmpty()) {
                        Text(
                            text = "Enter invite code",
                            color = SkinTheme.colors.onSurfaceVariant,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    innerTextField()
                }
            },
        )
        Button(
            onClick = submit,
            enabled = canSubmit,
            shape = SkinTheme.shapes.pill,
            colors = ButtonDefaults.buttonColors(
                containerColor = SkinTheme.colors.accent,
                contentColor = SkinTheme.colors.onAccent,
                disabledContainerColor = SkinTheme.colors.pill,
                disabledContentColor = SkinTheme.colors.onSurfaceVariant,
            ),
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    color = SkinTheme.colors.onSurfaceVariant,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(18.dp),
                )
            } else {
                Text(text = "Add", style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}
